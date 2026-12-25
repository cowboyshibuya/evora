const PROFILE_IMAGE_HOSTS = ["googleusercontent.com", "githubusercontent.com"];

/**
 * Teammates' browsers load this address, so only pictures hosted by the
 * sign-in providers are shared. Anything else falls back to initials.
 */
export function profileImageUrl(image?: string | null) {
  if (!image || !URL.canParse(image)) return null;
  const { protocol, hostname, href } = new URL(image);
  return protocol === "https:" &&
    PROFILE_IMAGE_HOSTS.some((host) => hostname.endsWith(`.${host}`))
    ? href
    : null;
}
