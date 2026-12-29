/** Imported first: policy.ts takes the current folder as the one Jarvis may write to freely. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const workspace = path.join(os.homedir(), '.jarvis', 'workspace');
fs.mkdirSync(workspace, { recursive: true });
// The real path: Windows also has short names ("USERNA~1") that would not match later
process.chdir(fs.realpathSync.native(workspace));
