// Runs after `pnpm install`. Makes Git use .githooks, so that the check for
// secrets before each push works without another tool or step.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const root = `${import.meta.dirname}/..`;
// There is no repository in a Docker build.
if (existsSync(`${root}/.git`)) {
  execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: root, stdio: 'inherit' });
}
