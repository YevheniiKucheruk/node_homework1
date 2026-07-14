import {EventEmitter} from 'events';
import fs from 'fs';
import fsPromises from 'fs/promises';
import path from 'path';
import {pipeline} from 'stream/promises';

const CATEGORIES = {
  Documents: ['.pdf', '.docx', '.doc', '.txt', '.md', '.xlsx', '.pptx', '.csv'],
  Images: ['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.bmp'],
  Archives: ['.zip', '.rar', '.tar', '.gz', '.7z'],
  Code: ['.js', '.py', '.java', '.cpp', '.html', '.css', '.json', '.ts', '.sh'],
  Videos: ['.mp4', '.avi', '.mkv', '.mov', '.webm'],
  Other: []
};

const STREAM_THRESHOLD = 10 * 1024 * 1024;

export class Organizer extends EventEmitter {
  constructor() {
    super();
    this.totalFiles = 0;
    this.processedFiles = 0;
  }

  /**
   * Визначає категорію за розширенням файлу
   * @param {string} filePath 
   * @returns {string}
   */
  _getCategory(filePath) {
    const ext = path.extname(filePath).toLowerCase();
    for (const [category, extensions] of Object.entries(CATEGORIES)) {
      if (extensions.includes(ext)) {
        return category;
      }
    }
    return 'Other';
  }

  /**
   * Генерує унікальне ім'я файлу, якщо воно вже зайняте в цільовій директорії
   * @param {string} targetDir 
   * @param {string} fileName 
   * @returns {Promise<string>}
   */
  async _getUniqueTargetPatg(targetDir, fileName) {
    const ext = path.extname(fileName);
    const base = path.basename(fileName, ext);
    let targetPath = path.join(targetDir, fileName);
    let counter = 1;

    while (true) {
      try {
        await fsPromises.access(targetPath);
        const newName = `${base}(${counter})${ext}`;
        targetPath = path.join(targetDir, newName);
        counter++;
      } catch (err) {
        if (err.code === 'ENOENT') {
          break;
        }
        throw err;
      }
    }
    return targetPath;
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
   * Запуск процесу сортування
   * @param {string} sourceDir 
   * @param {string} targetDir 
   */
  async organize(sourceDir, targetDir) {
    try {
      this.emit('organize-start', { source: sourceDir, target: targetDir });

      const allFiles = await this._getAllFiles(sourceDir);
      this.totalFiles = allFiles.length;

      this.emit('folders-creation-start');
      for (const category of Object.keys(CATEGORIES)) {
        const catPath = path.join(targetDir, category);
        await fsPromises.mkdir(catPath, { recursive: true });
      }
      this.emit('folders-creation-complete');

      const stats = {
        copiedFiles: 0,
        totalCopiedSize: 0,
        byCategory: {}
      };

      for (const category of Object.keys(CATEGORIES)) {
        stats.byCategory[category] = 0;
      }

      for (const filePath of allFiles) {
        const fileName = path.basename(filePath);
        const category = this._getCategory(filePath);
        const categoryDir = path.join(targetDir, category);
        const finalTargetPath = await this._getUniqueTargetPatg(categoryDir, fileName);

        const fileStats = await fsPromises.stat(filePath);
        const size = fileStats.size;

        this.emit('copy-start', { file: fileName, size });

        try {
          if (size >= STREAM_THRESHOLD) {
            await pipeline(
              fs.createReadStream(filePath),
              fs.createWriteStream(finalTargetPath)
            );
          } else {
            await fsPromises.copyFile(filePath, finalTargetPath);
          }

          stats.copiedFiles++;
          stats.totalCopiedSize += size;
          stats.byCategory[category]++;
          this.processedFiles++;

          this.emit('copy-complete', {
            current: this.processedFiles,
            total: this.totalFiles,
            file: fileName
          });

        } catch (copyErr) {
          this.emit('copy-error', { file: fileName, error: copyErr });
        }
      }

      this.emit('organize-complete', stats);
      return stats;

    } catch (error) {
      this.emit('error', error);
      throw error;
    }
  }
}