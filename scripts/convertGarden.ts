/**
 * Converts the old garten.json and a plan into a new plan with garden data.
 * It never changes its inputs, and it never overwrites a file.
 *
 * Usage:
 *   node scripts/convertGarden.ts <plan.sh3d> <garten.json> <new-plan.sh3d> [report.txt]
 *
 * Without report.txt, the report goes to the standard output only.
 * Needs Node 23.6 or newer, which runs TypeScript directly.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { convertPlan } from "./gardenConversion.ts";

const [planPath, gardenPath, outputPath, reportPath, ...rest] = process.argv.slice(2);
if (!planPath || !gardenPath || !outputPath || rest.length > 0) {
  console.error("Usage: node scripts/convertGarden.ts <plan.sh3d> <garten.json> <new-plan.sh3d> [report.txt]");
  process.exit(2);
}

try {
  const inputs = [planPath, gardenPath].map((path) => resolve(path));
  const outputs = [outputPath, reportPath].filter((path) => path !== undefined).map((path) => resolve(path));
  for (const path of outputs) {
    if (inputs.includes(path) || existsSync(path)) throw new Error(`Refusing to overwrite ${path}`);
  }
  if (new Set(outputs).size !== outputs.length) throw new Error("The report needs its own file");

  const conversion = await convertPlan(readFileSync(planPath), readFileSync(gardenPath, "utf8"));
  // "wx" fails if the file appeared in the meantime.
  writeFileSync(outputPath, conversion.plan, { flag: "wx" });
  if (reportPath) writeFileSync(reportPath, conversion.report, { flag: "wx" });
  console.log(conversion.report);
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
