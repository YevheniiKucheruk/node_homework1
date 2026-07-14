import {EventEmitter} from 'events';
import fs from 'fs/promises';
import path from 'path';

export class Scanner extends EventEmitter {
  constructor() {
    super();
    this.totalFiles = 0;
    this.processedFiles = 0;
  }

  /**
   * Головний метод для запуску сканування
   * @param {string} directoryPath 
   */
  async scan(directoryPath) {
    try {
      this.emit('scan-start', { directory: directoryPath });

      const allFilePaths = await this._getAllFiles(directoryPath);
      this.totalFiles = allFilePaths.length;

      const statistics = {
        totalFiles: 0,
        totalSize: 0,
        byType: new Map(),
        byAge: {
          last7Days: 0,
          last30Days: 0,
          olderThan90: 0,
          other: 0
        },
        largestFiles: [],
        oldestFile: null
      };

      const now = Date.now();

      for (const filePath of allFilePaths) {
        try {
          const stats = await fs.stat(filePath);
          const ext = path.extname(filePath).toLowerCase() || '(no extension)';
          const size = stats.size;
          const mtime = stats.mtime;
          const ageInDays = (now - mtime.getTime()) / (1000 * 60 * 60 * 24);

          // 1. Загальні дані
          statistics.totalFiles++;
          statistics.totalSize += size;

          // 2. Групування за типом
          if (!statistics.byType.has(ext)) {
            statistics.byType.set(ext, { count: 0, size: 0 });
          }
          const typeStats = statistics.byType.get(ext);
          typeStats.count++;
          typeStats.size += size;

          // 3. Розподіл за віком
          if (ageInDays <= 7) {
            statistics.byAge.last7Days++;
          } else if (ageInDays <= 30) {
            statistics.byAge.last30Days++;
          } else if (ageInDays > 90) {
            statistics.byAge.olderThan90++;
          } else {
            statistics.byAge.other++;
          }

          // 4. Пошук ТОП-3 найбільших
          statistics.largestFiles.push({
            name: path.basename(filePath),
            size,
            path: filePath
          });
          statistics.largestFiles.sort((a, b) => b.size - a.size);
          if (statistics.largestFiles.length > 3) {
            statistics.largestFiles.pop();
          }

          // 5. Пошук найстарішого
          if (!statistics.oldestFile || mtime < statistics.oldestFile.mtime) {
            statistics.oldestFile = {
              name: path.basename(filePath),
              mtime,
              daysOld: Math.floor(ageInDays)
            };
          }

          this.processedFiles++;
          // Сповіщаємо про прогрес обробки файлу
          this.emit('file-found', {
            current: this.processedFiles,
            total: this.totalFiles,
            filePath,
            size
          });

        } catch (fileError) {
          // Якщо один файл заблокований або недоступний, продовжуємо сканування інших
          this.emit('file-error', { path: filePath, error: fileError });
        }
      }

      this.emit('scan-complete', statistics);
      return statistics;

    } catch (error) {
      this.emit('error', error);
      throw error;
    }
  }

  /**
   * Рекурсивне отримання списку всіх файлів у директорії
   * @param {string} dir 
   * @returns {Promise<string[]>}
   * @private
   */
  async _getAllFiles(dir) {
    let results = [];
    const list = await fs.readdir(dir, { withFileTypes: true });
    
    for (const file of list) {
      const resPath = path.resolve(dir, file.name);
      if (file.isDirectory()) {
        const subFiles = await this._getAllFiles(resPath);
        results = results.concat(subFiles);
      } else if (file.isFile()) {
        results.push(resPath);
      }
    }
    return results;
  }
}