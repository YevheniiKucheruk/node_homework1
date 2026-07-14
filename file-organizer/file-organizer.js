import path from 'path';
import {Scanner} from './lib/scanner.js';
import {DuplicateFinder} from './lib/duplicates.js';
import {Organizer} from './lib/organizer.js';
import {Cleanup} from './lib/cleanup.js';
import {formatSize, drawProgressBar, handleError} from './lib/utils.js';

const [,, command, targetPath, ...flags] = process.argv;

async function main() {
  if (!command) {
    showHelp();
    return;
  }
  // Перевірка наявності шляху для команд, які його вимагають
  if (['scan', 'duplicates', 'organize', 'cleanup'].includes(command) && !targetPath) {
    console.error(`Помилка: Вкажіть шлях до директорії.`);
    process.exit(1);
  }

  const resolvedPath = targetPath ? path.resolve(targetPath) : null;

  switch (command) {
    case 'scan':{
      const scanner = new Scanner();

      scanner.on('scan-start', (data) => {
        console.log(`📂 Scanning: ${data.directory}`);
        process.stdout.write('Processing... ░░░░░░░░░░░░░░░░░░░░ 0/0 files');
      });

      scanner.on('file-found', (data) => {
        process.stdout.clearLine(0);
        process.stdout.cursorTo(0);
        const bar = drawProgressBar(data.current, data.total);
        process.stdout.write(`Processing... ${bar}`);
      });

      scanner.on('file-error', (data) => {
        console.warn(`\n⚠️  Пропущено файл через помилку доступу: ${data.path}`);
      });

      scanner.on('scan-complete', (stats) => {
        console.log('\n\n📊 Scan Results:');
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log(`Total files: ${stats.totalFiles}`);
        console.log(`Total size:  ${formatSize(stats.totalSize)}`);
        console.log('\nBy File Type:');

        // Сортуємо типи файлів за розміром (від більшого до меншого)
        const sortedTypes = [...stats.byType.entries()].sort((a, b) => b[1].size - a[1].size);
        for (const [ext, data] of sortedTypes) {
          console.log(`  ${ext.padEnd(8)} ${data.count.toString().padStart(3)} files   ${formatSize(data.size).padStart(10)}`);
        }

        console.log('\nFile Age:');
        console.log(`  Last 7 days:    ${stats.byAge.last7Days} files`);
        console.log(`  Last 30 days:   ${stats.byAge.last30Days} files`);
        console.log(`  Older than 90:  ${stats.byAge.olderThan90} files`);

        console.log('\nLargest files:');
        if (stats.largestFiles.length === 0) {
          console.log('  Не знайдено файлів.');
        } else {
          stats.largestFiles.forEach((file, index) => {
            console.log(`  ${index + 1}. ${file.name.padEnd(30)} ${formatSize(file.size)}`);
          });
        }

        console.log('\nOldest file:');
        if (stats.oldestFile) {
          console.log(`  ${stats.oldestFile.name} (modified ${stats.oldestFile.daysOld} days ago)`);
        } else {
          console.log('  Не знайдено.');
        }
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      });

      try {
        await scanner.scan(resolvedPath);
      } catch (err) {
        handleError(err, resolvedPath);
      }
      break;
    }
      
    case 'duplicates': {
      const finder = new DuplicateFinder();

      finder.on('search-start', (data) => {
        console.log(`🔍 Searching for duplicates in: ${data.directory}`);
        process.stdout.write('Calculating hashes... ░░░░░░░░░░░░░░░░░░░░ 0/0 files');
      });

      finder.on('file-processed', (data) => {
        process.stdout.clearLine(0);
        process.stdout.cursorTo(0);
        const bar = drawProgressBar(data.current, data.total);
        process.stdout.write(`Calculating hashes... ${bar}`);
      });

      finder.on('file-error', (data) => {
        console.warn(`\nПропущено файл при підрахунку хешу: ${data.path}`);
      });

      finder.on('duplicates-found', (result) => {
        console.log(`\n\nFound ${result.groups.length} duplicate groups (${formatSize(result.totalWastedSpace)} wasted):`);

        if (result.groups.length === 0) {
          console.log('\nЧудово! Дублікатів не знайдено.');
          return;
        }

        result.groups.forEach((group, index) => {
          console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
          console.log(`Group ${index + 1} (${group.files.length} copies, ${formatSize(group.fileSize)} each):`);
          console.log(`  SHA-256: ${group.hash}`);
          console.log('');
          group.files.forEach(filePath => {
            const relativePath = path.relative(resolvedPath, filePath);
            console.log(`  📄 ${relativePath}`);
          });
          console.log(`\n  Wasted space: ${formatSize(group.wastedSpace)}`);
        });

        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log(`💾 Total wasted space: ${formatSize(result.totalWastedSpace)}`);
      });

      try {
        await finder.findDuplicates(resolvedPath);
      } catch (err) {
        handleError(err, resolvedPath);
      }
      break;
    }
      
    case 'organize': {
      const outputIndex = flags.indexOf('--output');
      if (outputIndex === -1 || !flags[outputIndex + 1]) {
        console.error('Помилка: Вкажіть цільову папку за допомогою прапорця --output <шлях>');
        process.exit(1);
      }

      const rawOutputPath = flags[outputIndex + 1];
      const resolvedOutputPath = path.resolve(rawOutputPath);

      if (resolvedPath === resolvedOutputPath) {
        console.error('Помилка: Джерело та цільова папка не можуть бути однаковими!');
        process.exit(1);
      }

      const organizer = new Organizer();

      organizer.on('organize-start', (data) => {
        console.log(`📦 Organizing: ${data.source}`);
        console.log(`Target:     ${data.target}\n`);
      });

      organizer.on('folders-creation-start', () => {
        console.log('Creating folders...');
      });

      organizer.on('folders-creation-complete', () => {
        console.log('  ✓ Folders prepared successfully.');
        console.log('\nCopying files... ░░░░░░░░░░░░░░░░░░░░ 0/0 files');
      });

      organizer.on('copy-complete', (data) => {
        process.stdout.clearLine(0);
        process.stdout.cursorTo(0);
        const bar = drawProgressBar(data.current, data.total);
        process.stdout.write(`Copying files... ${bar}`);
      });

      organizer.on('copy-error', (data) => {
        console.warn(`\nПомилка копіювання файлу: ${data.file}. Причина: ${data.error.message}`);
      });

      organizer.on('organize-complete', (stats) => {
        console.log('\n\n✅ Organization complete!');
        console.log('Summary:');
        for (const [category, count] of Object.entries(stats.byCategory)) {
          if (count > 0) {
            console.log(`  ${category.padEnd(10)}: ${count.toString().padStart(3)} files → ${path.basename(resolvedOutputPath)}/${category}/`);
          }
        }
        console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log(`Total copied: ${stats.copiedFiles} files (${formatSize(stats.totalCopiedSize)})`);
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      });

      try {
        await organizer.organize(resolvedPath, resolvedOutputPath);
      } catch (err) {
        handleError(err, resolvedPath);
      }
      break;
    }
      
    case 'cleanup': {
      const olderThanIndex = flags.indexOf('--older-than');
      if (olderThanIndex === -1 || !flags[olderThanIndex + 1]) {
        console.error('Помилка: Вкажіть вік файлів у днях через параметр --older-than <days>');
        process.exit(1);
      }

      const daysThreshold = parseInt(flags[olderThanIndex + 1], 10);
      if (isNaN(daysThreshold) || daysThreshold < 0) {
        console.error('Помилка: Параметр --older-than повинен бути позитивним числом.');
        process.exit(1);
      }

      const confirmDelete = flags.includes('--confirm');

      const cleanup = new Cleanup();

      cleanup.on('cleanup-start', (data) => {
        console.log(`\n🧹 Cleanup: ${data.directory}`);
        console.log(`Looking for files older than ${data.threshold} days...\n`);
      });

      cleanup.on('deletion-start', (data) => {
        console.log(`\n⚠️  DELETING ${data.totalCount} files (${formatSize(data.totalSize)}). This action cannot be undone!`);
        process.stdout.write('Deleting... ░░░░░░░░░░░░░░░░░░░░ 0/0 files');
      });

      cleanup.on('file-deleted', (data) => {
        process.stdout.clearLine(0);
        process.stdout.cursorTo(0);
        const bar = drawProgressBar(data.current, data.total);
        process.stdout.write(`Deleting... ${bar}`);
      });

      cleanup.on('delete-error', (data) => {
        console.warn(`\nНе вдалося видалити файл: ${data.file}. Причина: ${data.error.message}`);
      });

      cleanup.on('cleanup-complete', (stats) => {
        if (!stats.deleted) {
          console.log(`Found ${stats.totalCount} files to delete:\n`);
          console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
          
          const limit = 10;
          stats.files.slice(0, limit).forEach(file => {
            const formattedDate = file.mtime.toISOString().split('T')[0];
            console.log(`${file.name}`);
            console.log(`  Size: ${formatSize(file.size)}`);
            console.log(`  Modified: ${file.daysOld} days ago (${formattedDate})\n`);
          });

          if (stats.totalCount > limit) {
            console.log(`... (${stats.totalCount - limit} more files)`);
            console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
          }

          console.log(`Total: ${stats.totalCount} files (${formatSize(stats.totalSize)})`);
          console.log('\n⚠️  DRY RUN MODE: No files were deleted.');
          console.log('To actually delete these files, run with --confirm flag.');
        } else {
          console.log('\n\n✅ Cleanup complete!');
          console.log(`Deleted: ${stats.totalCount} files (${formatSize(stats.totalSize)} freed)`);
        }
      });

      try {
        await cleanup.runCleanup(resolvedPath, daysThreshold, confirmDelete);
      } catch (err) {
        handleError(err, resolvedPath);
      }
      break;
    }   
      
    default:
      console.error(`Невідома команда: ${command}`);
      showHelp();
      process.exit(1);
  }
}

function showHelp() {
  console.log(`
File Organizer CLI
Використання: node file-organizer.js <команда> <шлях> [опції]

Доступні команди:
  scan <dir>             - Рекурсивний аналіз директорії та збір статистики
  duplicates <dir>       - Пошук дублікатів за хешем SHA-256
  organize <dir> --output <out_dir> - Сортування файлів за категоріями
  cleanup <dir> --older-than <days> [--confirm] - Видалення застарілих файлів
  `);
}

main().catch(err => handleError(err, targetPath || ''));