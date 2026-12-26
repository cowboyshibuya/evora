import { Fragment, useEffect, useRef } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

/*
 * A headline that arrives word by word, each one resolving from large pixels.
 * The words are ordinary text throughout; the pixels are drawn over them.
 */

/** Pixel sizes as a share of the font size, from coarse to fine. */
const SIZES = [0.34, 0.24, 0.16, 0.1, 0.06, 0.035];
const SIZE_MS = 75,
  WORD_MS = 190,
  /** Lets the tree beside it start first. */
  LEAD_MS = 350;

/** Draws one word as a mosaic and returns the canvas over it. */
function overlay(word: HTMLElement) {
  const style = getComputedStyle(word),
    font = parseFloat(style.fontSize),
    bleed = font * 0.2,
    width = word.offsetWidth + bleed * 2,
    height = word.offsetHeight + bleed * 2,
    ratio = Math.min(window.devicePixelRatio || 1, 2),
    canvas = document.createElement("canvas"),
    small = document.createElement("canvas"),
    context = canvas.getContext("2d")!,
    ink = small.getContext("2d")!;
  canvas.setAttribute("aria-hidden", "true");
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  Object.assign(canvas.style, {
    position: "absolute",
    left: `${-bleed}px`,
    top: `${-bleed}px`,
    width: `${width}px`,
    height: `${height}px`,
    maxWidth: "none",
    pointerEvents: "none",
  });
  word.parentElement!.appendChild(canvas);
  const paint = (step: number) => {
    const size = SIZES[step] * font;
    small.width = Math.ceil(width / size);
    small.height = Math.ceil(height / size);
    ink.scale(1 / size, 1 / size);
    ink.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    ink.letterSpacing = style.letterSpacing;
    ink.fillStyle = style.color;
    const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } =
      ink.measureText(word.textContent!);
    ink.fillText(
      word.textContent!,
      bleed,
      bleed + (word.offsetHeight - up - down) / 2 + up,
    );
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingEnabled = false;
    context.drawImage(
      small,
      0,
      0,
      small.width * size * ratio,
      small.height * size * ratio,
    );
  };
  return { canvas, paint };
}

export function PixelText({
  lines,
  as: Heading = "h2",
}: {
  lines: string[];
  as?: "h1" | "h2";
}) {
  const heading = useRef<HTMLHeadingElement>(null),
    reduced = useReducedMotion(),
    text = lines.join("\n");
  useEffect(() => {
    if (reduced || !heading.current) return;
    const words = [
      ...heading.current.querySelectorAll<HTMLElement>("[data-word]"),
    ];
    const drawn: (ReturnType<typeof overlay> | undefined)[] = [];
    let frame = 0,
      began = 0,
      stopped = false;
    const finish = () => {
      stopped = true;
      cancelAnimationFrame(frame);
      drawn.forEach((word) => word?.canvas.remove());
      words.forEach((word) => (word.style.opacity = ""));
    };
    words.forEach((word) => {
      word.style.opacity = "0";
      // Takes over from the style that holds server-rendered words back.
      word.style.animation = "none";
    });
    const draw = (now: number) => {
      if (stopped) return;
      began ||= now;
      let waiting = false;
      words.forEach((word, index) => {
        const step = Math.floor(
          (now - began - LEAD_MS - index * WORD_MS) / SIZE_MS,
        );
        if (step < SIZES.length) waiting = true;
        if (step < 0) return;
        if (step >= SIZES.length) {
          drawn[index]?.canvas.remove();
          word.style.opacity = "";
        } else (drawn[index] ||= overlay(word)).paint(step);
      });
      if (waiting) frame = requestAnimationFrame(draw);
    };
    // Draw with the real typeface, but never keep the words back for long.
    const style = getComputedStyle(heading.current);
    Promise.race([
      document.fonts.load(`${style.fontSize} ${style.fontFamily}`, text),
      new Promise((resolve) => setTimeout(resolve, 800)),
    ]).then(() => {
      if (!stopped) frame = requestAnimationFrame(draw);
    }, finish);
    return finish;
  }, [reduced, text]);
  return (
    <Heading ref={heading}>
      {lines.map((line, index) => (
        <Fragment key={index}>
          {index > 0 && <br />}
          {line.split(" ").map((word, position) => (
            <Fragment key={position}>
              {position > 0 && " "}
              <span className="pixel-word">
                <span data-word>{word}</span>
              </span>
            </Fragment>
          ))}
        </Fragment>
      ))}
    </Heading>
  );
}
