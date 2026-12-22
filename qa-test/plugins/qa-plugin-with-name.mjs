/** @type {import('dotenv-codegen').DotenvCodegenPlugin} */
const plugin = {
  name: "qa-plugin",
  transformSource(input) {
    return { ...input.values };
  },
};
export default plugin;
