import { existsSync } from "node:fs";
import path from "node:path";

import type { EnvContract } from "./schema/schema-model.js";
import { importModule } from "./utils/import-module.js";
import type { ValidationReport } from "./validation/types.js";

export type DotenvCodegenPlugin = {
  name: string;
  transformContract?: (contract: EnvContract) => EnvContract;
  transformSource?: (input: {
    environment: string;
    values: Record<string, string>;
  }) => Record<string, string>;
  transformReport?: (report: ValidationReport) => ValidationReport;
};

export type PluginReference = string | DotenvCodegenPlugin;

type LoadPluginsOptions = {
  pluginPaths: string[];
  configPlugins?: PluginReference[];
  cwd?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPlugin(value: unknown): value is DotenvCodegenPlugin {
  if (!isRecord(value)) return false;
  if (typeof value.name !== "string") return false;
  if (value.transformContract !== undefined && typeof value.transformContract !== "function") {
    return false;
  }
  if (value.transformSource !== undefined && typeof value.transformSource !== "function") {
    return false;
  }
  if (value.transformReport !== undefined && typeof value.transformReport !== "function") {
    return false;
  }
  return true;
}

async function loadPluginFromPath(pluginPath: string, cwd: string): Promise<DotenvCodegenPlugin> {
  const resolvedPath = path.resolve(cwd, pluginPath);
  if (!existsSync(resolvedPath)) {
    throw new Error(`Plugin not found: ${pluginPath}`);
  }
  const moduleValue = await importModule(resolvedPath);
  const candidate = moduleValue.default ?? moduleValue.plugin;
  if (isPlugin(candidate)) return candidate;
  throw new Error(
    `Invalid plugin at ${resolvedPath}.\n` +
      `Expected a default export matching:\n` +
      `  { name: string,\n` +
      `    transformSource?(ctx: { environment: string; values: Record<string, string> }): Record<string, string>,\n` +
      `    transformReport?(report: ValidationReport): ValidationReport,\n` +
      `    transformContract?(contract: EnvContract): EnvContract }`,
  );
}

export async function loadPlugins(options: LoadPluginsOptions): Promise<DotenvCodegenPlugin[]> {
  const cwd = options.cwd ?? process.cwd();
  const plugins: DotenvCodegenPlugin[] = [];

  const references: PluginReference[] = [...(options.configPlugins ?? []), ...options.pluginPaths];

  for (const reference of references) {
    if (typeof reference === "string") {
      plugins.push(await loadPluginFromPath(reference, cwd));
      continue;
    }
    if (isPlugin(reference)) {
      plugins.push(reference);
      continue;
    }
    throw new Error("Invalid plugin reference in configuration.");
  }

  return plugins;
}

/** Rejects what a plugin returned, for example a promise. Never shows it: it can hold secrets. */
function assertResult(isValid: boolean, plugin: DotenvCodegenPlugin, expected: string): void {
  if (isValid) return;
  throw new Error(`The plugin ${plugin.name} is not valid: ${expected}, without a promise.`);
}

function isTextRecord(value: unknown): value is Record<string, string> {
  if (!isRecord(value) || value instanceof Promise) return false;
  return Object.values(value).every((item) => typeof item === "string");
}

function hasFields(value: unknown, type: "string" | "number", names: readonly string[]): boolean {
  return isRecord(value) && names.every((name) => typeof value[name] === type);
}

function isReport(value: unknown): value is ValidationReport {
  if (!isRecord(value) || !Array.isArray(value.issues)) return false;
  return (
    value.schemaVersion === 1 &&
    (value.status === "ok" || value.status === "fail") &&
    hasFields(value.summary, "number", ["errors", "warnings", "total"]) &&
    hasFields(value.meta, "string", ["env", "timestamp"]) &&
    value.issues.every((issue) =>
      hasFields(issue, "string", ["code", "type", "severity", "key", "environment", "message"]),
    )
  );
}

export function applyContractPlugins(
  contract: EnvContract,
  plugins: readonly DotenvCodegenPlugin[],
): EnvContract {
  let next = contract;
  for (const plugin of plugins) {
    if (plugin.transformContract === undefined) continue;
    next = plugin.transformContract(next);
    const isContract = isRecord(next) && Array.isArray(next.vars);
    assertResult(isContract, plugin, "transformContract has to return `{ vars: [...] }`");
  }
  return next;
}

export function applySourcePlugins(
  params: { environment: string; values: Record<string, string> },
  plugins: readonly DotenvCodegenPlugin[],
): Record<string, string> {
  let next = params.values;
  for (const plugin of plugins) {
    if (plugin.transformSource === undefined) continue;
    next = plugin.transformSource({ environment: params.environment, values: next });
    assertResult(
      isTextRecord(next),
      plugin,
      "transformSource has to return an object with only texts",
    );
  }
  return next;
}

export function applyReportPlugins(
  report: ValidationReport,
  plugins: readonly DotenvCodegenPlugin[],
): ValidationReport {
  let next = report;
  for (const plugin of plugins) {
    if (plugin.transformReport === undefined) continue;
    next = plugin.transformReport(next);
    assertResult(isReport(next), plugin, "transformReport has to return a report");
  }
  return next;
}
