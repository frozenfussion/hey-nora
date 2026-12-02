import { defineConfig } from 'vite';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

// Keep the large model in one source location and retain its stable URL.
export default defineConfig({
  plugins: [
    {
      name: 'nora-assets',
      async writeBundle() {
        await mkdir('dist/assets', { recursive: true });
        for (const name of ['nora.vrm', 'logo-mark.svg']) {
          await copyFile('../assets/' + name, 'dist/assets/' + name);
        }
        await copyFile('../assets/nora-portrait.png', 'dist/assets/nora-portrait.png');
        const notices = [];
        for (const pkg of [
          'three',
          '@pixiv/three-vrm',
          '@fontsource/inter',
          '@fontsource/cormorant-garamond',
        ]) {
          notices.push(pkg + '\n' + (await readFile('node_modules/' + pkg + '/LICENSE', 'utf8')));
        }
        await writeFile('dist/third-party-licences.txt', notices.join('\n\n'));
      },
    },
  ],
});
