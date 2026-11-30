export function displayNameFromEmail(userName: string): string | null {
  const localPart = userName.split("@")[0]?.trim() ?? "";

  if (!localPart || /\d{3,}/.test(localPart)) {
    return null;
  }

  const words = localPart.split(/[._-]+/).filter(Boolean);

  if (words.length === 0) {
    return null;
  }

  return words
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
