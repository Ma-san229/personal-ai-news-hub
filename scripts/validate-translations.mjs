import { readdir, readFile } from "node:fs/promises";
import { sourceDigest, validateSidecar, validateSidecarShape } from "./lib/daily-translations.mjs";
const strict=process.argv.includes("--strict");
const dir = new URL("../pages/daily/",import.meta.url);
const files=(await readdir(dir)).filter(name=>/^\d{4}-\d{2}-\d{2}\.i18n\.json$/.test(name));
for(const name of files){
  const report=JSON.parse(await readFile(new URL(name.replace(".i18n",""),dir),"utf8"));
  const sidecar=JSON.parse(await readFile(new URL(name,dir),"utf8"));
  if(!validateSidecarShape(sidecar)){console.error(name+": invalid sidecar shape");process.exitCode=1;continue;}
  if(sidecar.sourceDigest!==sourceDigest(report)){
    console.warn(name+": stale translation sidecar, omitted from the index");
    if(strict)process.exitCode=1;
    continue;
  }
  const locales=validateSidecar(report,sidecar);
  if (!locales.length || locales.length!==Object.keys(sidecar.translations||{}).length) {
    console.error(name+": invalid or stale translation sidecar");
    process.exitCode=1;
  } else console.log(name+": "+locales.join(", "));
}
