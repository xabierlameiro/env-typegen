// Checks the version before loading the rest, which an old Node.js cannot even import.
import { unsupportedNodeMessage } from "./node-version.js";

const problem = unsupportedNodeMessage(process.versions.node);
if (problem === undefined) {
  const { main, reportFailure } = await import("./cli.js");
  const argv = process.argv.slice(2);
  // By default Node.js exits with 1, which means that the variables have problems.
  process.on("uncaughtException", (err) => {
    process.exitCode = reportFailure(err, argv);
    process.exit();
  });
  // `dotenv-codegen check | head -1` closes stdout early, which is not a failure.
  process.stdout.on("error", (err: NodeJS.ErrnoException) => {
    if (err.code !== "EPIPE") throw err;
  });
  // What Node.js exits with if a module that is being imported never finishes.
  process.exitCode = 2;
  process.exitCode = await main(argv);
} else {
  console.error(problem);
  process.exitCode = 2;
}
