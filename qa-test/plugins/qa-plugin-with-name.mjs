/** @type {import('dotenv-codegen').EnvTypegenPlugin} */
const plugin = {
  name: "qa-plugin",
  transformSource(input) {
    return { ...input.values };
  },
};
export default plugin;
