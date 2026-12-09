// Reads the YAML config, substitutes ${VAR} from the environment and validates it.
// Every failure here is a UserError with exit code 2 and a message that names the problem.
import { readFile } from 'node:fs/promises';
import { parse } from 'yaml';
import { configSchema, resolveJobs, type Job } from './schema.js';
import { ExitCode, UserError } from '../util/errors.js';

/** Replace ${VAR} with process.env.VAR. Unset variables are an error, never an empty string. */
export function interpolateEnv(text: string, env: NodeJS.ProcessEnv = process.env): string {
  const missing = new Set<string>();
  const out = text.replace(/\$\{([A-Z0-9_]+)\}/g, (_m, name: string) => {
    const v = env[name];
    if (v === undefined || v === '') missing.add(name);
    return v ?? '';
  });
  if (missing.size) {
    // Name them all at once, so a user with an empty .env fixes everything in one go.
    const names = [...missing].join(', ');
    throw new UserError(
      `environment variable ${names} ${missing.size > 1 ? 'are' : 'is'} referenced in the config but not set. Set it (GitHub Actions: Settings → Secrets and variables → Actions; Docker: .env), or remove the line that uses it (agentId is not needed with sink: export)`,
      ExitCode.ConfigInvalid,
    );
  }
  return out;
}

/** Interpolate ${VAR} in every string value (never in comments or keys). */
function interpolateValues(v: unknown, env: NodeJS.ProcessEnv): unknown {
  if (typeof v === 'string') return interpolateEnv(v, env);
  if (Array.isArray(v)) return v.map((x) => interpolateValues(x, env));
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, interpolateValues(x, env)]));
  }
  return v;
}

export function parseConfig(text: string, env: NodeJS.ProcessEnv = process.env): Job[] {
  let parsed: unknown;
  try {
    parsed = parse(text);
  } catch (e) {
    throw new UserError(`config is not valid YAML: ${(e as Error).message}`, ExitCode.ConfigInvalid);
  }
  // After parsing, so a commented-out ${VAR} is ignored instead of failing the run.
  const raw = interpolateValues(parsed, env);
  const res = configSchema.safeParse(raw);
  if (!res.success) {
    const msg = res.error.issues.map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`).join('\n');
    throw new UserError(`config is invalid:\n${msg}`, ExitCode.ConfigInvalid);
  }
  return resolveJobs(res.data);
}

export async function loadConfig(path: string): Promise<Job[]> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (e) {
    throw new UserError(
      `cannot read config file ${path} (${(e as NodeJS.ErrnoException).code ?? 'error'}). Run "init" to create one, or pass -c <path> before the command`,
      ExitCode.ConfigInvalid,
    );
  }
  return parseConfig(text);
}
