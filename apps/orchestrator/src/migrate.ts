import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

// The production image starts the apps with plain node, so nothing else brings
// the database up to the schema this version was built with. Without
// --accept-data-loss prisma refuses a change that would delete data: it throws
// here, and the orchestrator does not start on a schema it was not built for
export function migrate() {
  if (process.env.NODE_ENV !== 'production') {
    return;
  }

  // from apps/orchestrator/dist/apps/orchestrator/src
  const root = resolve(__dirname, '../../../../../..');
  console.log('Applying database schema...');
  execFileSync(
    process.execPath,
    [
      require.resolve('prisma/build/index.js'),
      'db',
      'push',
      '--skip-generate',
      '--schema',
      resolve(
        root,
        'libraries/nestjs-libraries/src/database/prisma/schema.prisma'
      ),
    ],
    { stdio: 'inherit' }
  );
}
