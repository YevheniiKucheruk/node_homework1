import {EventEmitter} from 'events';
import fs from 'fs';
import fsPromises from 'fs/promises';
import path from 'path';
import crypto from 'crypto';

export class DuplicateFinder extends EventEmitter {
  constructor() {
    super();
    this.totalFiles = 0;
    this.processedFiles = 0;
  }

  /**
   * Обчислює SHA-256 хеш файлу за допомогою Readable Stream
   * @param {string} filePath 
   * @returns {Promise<string>}
   */
  _calculateHash(filePath) {
    return new Promise((resolve, reject) => {
      const hash = crypto.createHash('sha256');
      const stream = fs.createReadStream(filePath);

      stream.on('data', (chunk) => {
        hash.update(chunk);
      });

      stream.on('end', () => {
        resolve(hash.digest('hex'));
      });

      stream.on('error', (err) => {
        reject(err);
      });
    });
  }

  /**
   * Рекурсивне отримання всіх файлів у директорії
   * @param {string} dir 
   * @returns {Promise<string[]>}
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
   * Пошук дублікатів
   * @param {string} directoryPath 
   */
  async findDuplicates(directoryPath) {
    try {
      this.emit('search-start', { directory: directoryPath });

      const allFilePaths = await this._getAllFiles(directoryPath);
      this.totalFiles = allFilePaths.length;

      const hashMap = new Map();

      for (const filePath of allFilePaths) {
        try {
          const stats = await fsPromises.stat(filePath);
          const hash = await this._calculateHash(filePath);

          if (!hashMap.has(hash)) {
            hashMap.set(hash, []);
          }
          hashMap.get(hash).push({ path: filePath, size: stats.size });

          this.processedFiles++;
          this.emit('file-processed', {
            current: this.processedFiles,
            total: this.totalFiles,
            filePath
          });
        } catch (fileError) {
          this.emit('file-error', { path: filePath, error: fileError });
        }
      }

      const duplicateGroups = [];
      let totalWastedSpace = 0;

      for (const [hash, files] of hashMap.entries()) {
        if (files.length > 1) {
          const fileSize = files[0].size;
          const wastedSpaceForGroup = fileSize * (files.length - 1);
          totalWastedSpace += wastedSpaceForGroup;

          duplicateGroups.push({
            hash,
            fileSize,
            wastedSpace: wastedSpaceForGroup,
            files: files.map(f => f.path)
          });
        }
      }

      const result = {
        groups: duplicateGroups,
        totalWastedSpace
      };

      this.emit('duplicates-found', result);
      return result;

    } catch (error) {
      this.emit('error', error);
      throw error;
    }
  }
}