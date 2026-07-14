import { EventEmitter } from 'events';
import fsPromises from 'fs/promises';
import path from 'path';

export class Cleanup extends EventEmitter {
  constructor() {
    super();
    this.totalFiles = 0;
    this.processedFiles = 0;
  }

  /**
   * Рекурсивне отримання всіх файлів у директорії
   */
  async _getAllFiles(dir) {
    let results = [];
    const list = await fsPromises.readdir(dir, { withFileTypes: true });
    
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

  /**
   * Пошук та видалення застарілих файлів
   * @param {string} directoryPath 
   * @param {number} daysThreshold 
   * @param {boolean} confirmDelete 
   */
  async runCleanup(directoryPath, daysThreshold, confirmDelete = false) {
    try {
      this.emit('cleanup-start', { directory: directoryPath, threshold: daysThreshold, confirm: confirmDelete });

      const allFiles = await this._getAllFiles(directoryPath);
      const now = Date.now();
      const filesToDelete = [];

      // 1. Спочатку фільтруємо файли, які старіші за вказану кількість днів
      for (const filePath of allFiles) {
        try {
          const stats = await fsPromises.stat(filePath);
          const fileAgeMs = now - stats.mtime.getTime();
          const daysOld = fileAgeMs / (1000 * 60 * 60 * 24);

          if (daysOld > daysThreshold) {
            filesToDelete.push({
              path: filePath,
              name: path.basename(filePath),
              size: stats.size,
              mtime: stats.mtime,
              daysOld: Math.floor(daysOld)
            });
            this.emit('file-found', { path: filePath, daysOld: Math.floor(daysOld) });
          }
        } catch (err) {
          this.emit('file-error', { path: filePath, error: err });
        }
      }

      const totalSize = filesToDelete.reduce((sum, f) => sum + f.size, 0);

      const scanResults = {
        files: filesToDelete,
        totalSize,
        totalCount: filesToDelete.length
      };

      // 2. Якщо режим "dry run" — просто повертаємо результат без видалення
      if (!confirmDelete) {
        this.emit('cleanup-complete', { ...scanResults, deleted: false });
        return scanResults;
      }

      // 3. Якщо режим "confirm" — виконуємо фактичне видалення
      this.totalFiles = filesToDelete.length;
      this.emit('deletion-start', { totalCount: this.totalFiles, totalSize });

      for (const file of filesToDelete) {
        try {
          await fsPromises.unlink(file.path);
          this.processedFiles++;
          this.emit('file-deleted', {
            current: this.processedFiles,
            total: this.totalFiles,
            file: file.name
          });
        } catch (delErr) {
          this.emit('delete-error', { file: file.name, error: delErr });
        }
      }

      this.emit('cleanup-complete', { ...scanResults, deleted: true });
      return scanResults;

    } catch (error) {
      this.emit('error', error);
      throw error;
    }
  }
}