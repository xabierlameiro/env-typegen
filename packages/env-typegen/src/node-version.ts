/** Says what is wrong with a version of Node, or returns `undefined` when it is supported. */
export function unsupportedNodeMessage(version: string): string | undefined {
  const [major = 0, minor = 0] = version.split(".").map(Number);
  if (major >= 24 || (major === 22 && minor >= 18)) return undefined;
  return `dotenv-codegen needs Node.js 22.18 or later, or 24 or later. This is ${version}.`;
}
