import { parse } from "@babel/parser";
import { readFile, readdir, stat } from "node:fs/promises";
import { resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import fr from "../src/lib/i18n/fr.json" with { type: "json" };

type AstNode = { type: string; [key: string]: unknown };
const node = (value: unknown): AstNode | undefined =>
  value !== null &&
  typeof value === "object" &&
  "type" in value &&
  typeof value.type === "string"
    ? (value as AstNode)
    : undefined;
const string = (value: unknown) => (typeof value === "string" ? value : "");
export const placeholders = (message: string) =>
  [
    ...new Set([...message.matchAll(/\{(\w+)\}/g)].map((match) => match[1])),
  ].sort();
const same = (a: string[], b: string[]) =>
  JSON.stringify(a) === JSON.stringify(b);
const copyAttributes = new Set([
  "aria-label",
  "title",
  "label",
  "placeholder",
  "description",
  "hint",
  "alt",
]);
const isProse = (value: string) =>
  /[A-Za-zÀ-ÿ]{2}/.test(value) &&
  !/^(evora|Evora|CSV|JSON|PDF|N|K)$/i.test(value.trim());

export function checkCatalog(catalog: Record<string, string>): string[] {
  return Object.entries(catalog).flatMap(([key, value]) => {
    if (!value.trim()) return [`Empty French translation: ${key}`];
    if (!same(placeholders(key), placeholders(value)))
      return [`Translation placeholders differ: ${key}`];
    return [];
  });
}

/** Source guards complement, and never substitute for, permission/runtime tests. */
export function checkSource(
  path: string,
  source: string,
  catalog: Record<string, string> = fr,
): string[] {
  const failures: string[] = [];
  if (
    path.startsWith("src/") &&
    /\btransition-all\b|transition\s*:\s*all\b/.test(source)
  )
    failures.push(`${path}: name transition properties explicitly`);
  if (path.endsWith(".css")) return failures;
  let ast: unknown;
  try {
    ast = parse(source, {
      sourceType: "module",
      plugins: ["typescript", "jsx"],
    });
  } catch {
    return [...failures, `${path}: source cannot be parsed`];
  }
  const visit = (value: unknown, ancestors: AstNode[] = []) => {
    if (Array.isArray(value)) {
      value.forEach((item) => visit(item, ancestors));
      return;
    }
    const current = node(value);
    if (!current) return;
    const location = `${path}:${(current.loc as { start?: { line?: number } } | undefined)?.start?.line || 1}`;
    if (current.type === "ImportDeclaration") {
      const module = string(node(current.source)?.value);
      if (
        path.startsWith("src/components/") &&
        !path.startsWith("src/components/ui/") &&
        module.startsWith("@radix-ui/")
      )
        failures.push(
          `${location}: use shared UI primitives for Radix behavior`,
        );
      if (
        path.endsWith(".spec.ts") &&
        ["bun:test", "vitest", "@jest/globals"].includes(module)
      )
        failures.push(
          `${location}: tests use the existing @playwright/test runner`,
        );
    }
    if (
      current.type === "ObjectProperty" &&
      path.startsWith("src/components/") &&
      ["value", "category", "status", "kind"].includes(
        string(node(current.key)?.name),
      ) &&
      node(node(current.value)?.callee)?.name === "t"
    )
      failures.push(
        `${location}: keep domain values canonical; translate their display labels`,
      );
    if (
      current.type === "ObjectProperty" &&
      path.startsWith("src/components/") &&
      ["color", "background", "backgroundColor", "borderColor"].includes(
        string(node(current.key)?.name),
      ) &&
      /^(#|rgb\(|hsl\(|oklch\()/.test(string(node(current.value)?.value))
    )
      failures.push(`${location}: use semantic color tokens`);
    if (current.type === "JSXText" && isProse(string(current.value)))
      failures.push(`${location}: translate visible JSX copy`);
    if (
      current.type === "JSXAttribute" &&
      copyAttributes.has(string(node(current.name)?.name))
    ) {
      const literal = node(current.value);
      if (literal?.type === "StringLiteral" && isProse(string(literal.value)))
        failures.push(`${location}: translate accessible/display copy`);
    }
    if (
      current.type === "CallExpression" &&
      node(current.callee)?.name === "plural"
    ) {
      const args = Array.isArray(current.arguments) ? current.arguments : [];
      for (const argument of args.slice(1, 3)) {
        const keyNode = node(argument);
        if (
          keyNode?.type === "StringLiteral" &&
          !Object.hasOwn(catalog, string(keyNode.value))
        )
          failures.push(
            `${location}: missing French plural message ${JSON.stringify(keyNode.value)}`,
          );
      }
    }
    if (
      path.startsWith("src/server/") &&
      current.type === "CallExpression" &&
      node(current.callee)?.name === "fail"
    ) {
      const args = Array.isArray(current.arguments) ? current.arguments : [];
      const message = node(args[1]);
      if (
        message?.type === "StringLiteral" &&
        !Object.hasOwn(catalog, string(message.value))
      )
        failures.push(
          `${location}: missing French API error ${JSON.stringify(message.value)}`,
        );
    }
    if (
      current.type === "CallExpression" &&
      node(current.callee)?.name === "t"
    ) {
      const args = Array.isArray(current.arguments) ? current.arguments : [];
      const keyNode = node(args[0]);
      if (keyNode?.type === "StringLiteral") {
        const key = string(keyNode.value);
        if (!Object.hasOwn(catalog, key))
          failures.push(
            `${location}: missing French message ${JSON.stringify(key)}`,
          );
        const expected = placeholders(key);
        const values = node(args[1]);
        if (values?.type === "ObjectExpression") {
          const actual = (
            Array.isArray(values.properties) ? values.properties : []
          )
            .map((property) => {
              const key = node(node(property)?.key);
              return string(key?.name || key?.value);
            })
            .filter(Boolean)
            .sort();
          if (!same(expected, actual))
            failures.push(
              `${location}: message arguments do not match placeholders`,
            );
        } else if (expected.length && !values)
          failures.push(`${location}: message needs interpolation arguments`);
      }
      if (!ancestors.some((ancestor) => /Function|Method/.test(ancestor.type)))
        failures.push(
          `${location}: do not cache translated labels at module scope`,
        );
    }
    for (const [key, child] of Object.entries(current))
      if (!["loc", "start", "end", "extra", "comments", "tokens"].includes(key))
        visit(child, [...ancestors, current]);
  };
  visit(ast);
  if (
    path.endsWith(".spec.ts") &&
    !/from\s+["']@playwright\/test["']/.test(source)
  )
    failures.push(`${path}: spec is not owned by the Playwright runner`);
  return failures;
}

export const requiredPaths = [
  "AGENTS.md",
  "CLAUDE.md",
  "DESIGN.md",
  ".agents/README.md",
  ".agents/roles/product-design.md",
  ".agents/roles/domain-data.md",
  ".agents/roles/verification.md",
  ".interface-design/system.md",
  "docs/standards.md",
  "docs/permissions.md",
  "docs/harness.md",
  "docs/testing.md",
  "docs/verification.md",
  "docs/localization.md",
  "src/components/README.md",
  "src/components/ui/dialog.tsx",
  "src/components/ui/select.tsx",
  "src/components/ui/data-table.tsx",
  "src/lib/permissions.ts",
  "src/lib/invoices.ts",
  "src/lib/validation.ts",
  "src/lib/i18n/index.ts",
  "src/lib/i18n/react.tsx",
  "tests/unit.config.ts",
  "tests/localization.spec.ts",
  "tests/localization-unit.spec.ts",
  "tests/harness.spec.ts",
  "scripts/deploy.ts",
];
export function checkInventory(paths: readonly string[]) {
  const present = new Set(paths);
  return requiredPaths
    .filter((path) => !present.has(path))
    .map((path) => `Missing harness source: ${path}`);
}
async function files(root: string, directory: string): Promise<string[]> {
  const entries = await readdir(resolve(root, directory), {
    withFileTypes: true,
  });
  const nested = await Promise.all(
    entries.map((entry) =>
      entry.isDirectory()
        ? files(root, `${directory}/${entry.name}`)
        : [`${directory}/${entry.name}`],
    ),
  );
  return nested.flat();
}
export async function checkProject(root = process.cwd()): Promise<string[]> {
  const inventory = [
    ...new Set([
      ...requiredPaths,
      ...(await files(root, "src")),
      ...(await files(root, "tests")),
      ...(await files(root, "scripts")),
    ]),
  ];
  const present: string[] = [];
  for (const path of inventory) {
    try {
      if ((await stat(resolve(root, path))).isFile()) present.push(path);
    } catch {
      /* Report missing registered sources below. */
    }
  }
  const catalog = JSON.parse(
    await readFile(resolve(root, "src/lib/i18n/fr.json"), "utf8"),
  ) as Record<string, string>;
  const failures = [...checkInventory(present), ...checkCatalog(catalog)];
  for (const path of present)
    if (/\.(tsx?|css)$/.test(path) && !path.endsWith(".gen.ts"))
      failures.push(
        ...checkSource(
          path,
          await readFile(resolve(root, path), "utf8"),
          catalog,
        ),
      );
  const unit = await readFile(resolve(root, "tests/unit.config.ts"), "utf8");
  const unitBlock = unit.match(/testMatch:\s*\[([\s\S]*?)\]/)?.[1] || "";
  const registered = [...unitBlock.matchAll(/["']([^"']+\.spec\.ts)["']/g)].map(
    (match) => `tests/${match[1]}`,
  );
  for (const path of registered)
    if (!present.includes(path))
      failures.push(`Missing registered unit spec: ${path}`);
  for (const path of present.filter((path) =>
    /(?:-unit|harness)\.spec\.ts$/.test(path),
  ))
    if (!registered.includes(path))
      failures.push(`Browser-free spec is not registered: ${path}`);
  return failures;
}

if (
  process.argv[1] &&
  relative(resolve(process.argv[1]), fileURLToPath(import.meta.url)) === ""
) {
  const failures = await checkProject();
  if (failures.length) {
    console.error(failures.join("\n"));
    process.exitCode = 1;
  } else
    console.log(
      "Repository, UI, localization and test-discovery guards passed.",
    );
}
