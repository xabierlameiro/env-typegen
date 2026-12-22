/** @type {import('dotenv-codegen').DotenvCodegenPlugin} */
const plugin = {
  name: "qa-plugin-2",
  transformSource(input) {
    return { ...input.values };
  },
};

export default plugin;
