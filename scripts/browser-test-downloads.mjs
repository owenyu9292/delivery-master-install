import { mkdir, readdir, unlink } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';

export function testDownloads(output) {
  const root = resolve(output);
  const directory = join(root, 'test-exports');
  return {
    async configure(send) {
      await mkdir(directory, { recursive: true });
      await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: directory });
    },
    async cleanup() {
      if (dirname(resolve(directory)) !== root) throw new Error('Test download directory escaped its run');
      const files = await readdir(directory, { withFileTypes: true }).catch(error => {
        if (error.code === 'ENOENT') return [];
        throw error;
      });
      let removed = 0;
      for (const file of files) {
        if (!file.isFile()) throw new Error('Unexpected nested test download');
        const path = resolve(directory, file.name);
        if (dirname(path) !== directory) throw new Error('Test download escaped its directory');
        await unlink(path);
        removed++;
      }
      console.log('Isolated test exports removed: ' + removed);
    },
  };
}
