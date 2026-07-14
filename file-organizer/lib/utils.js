/**
 * Конвертує розмір у байтах у зручний для читання формат (KB, MB, GB)
 * @param {number} bytes 
 * @returns {string}
 */
export function formatSize(bytes) {
  if (bytes < 1024) {
    return `${bytes} B`;
  } else if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  } else if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  } else {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
}

/**
 * Генерує рядок прогрес-бару для консолі
 * @param {number} current 
 * @param {number} total 
 * @param {number} width 
 * @returns {string}
 */
export function drawProgressBar(current, total, width = 20) {
  if (total === 0) total = 1; // Запобігання діленню на нуль
  const percentage = Math.min(current / total, 1);
  const filled = Math.round(percentage * width);
  const bar = '█'.repeat(filled) + '░'.repeat(width - filled);
  return `${bar} ${current}/${total} files`;
}

/**
 * Стандартизований обробник помилок файлової системи
 * @param {Error} error 
 * @param {string} path 
 */
export function handleError(error, path) {
  if (error.code === 'ENOENT') {
    console.error(`\nПомилка: Директорію або файл не знайдено: ${path}`);
  } else if (error.code === 'EACCES') {
    console.error(`\nПомилка: Доступ заборонено (немає прав): ${path}`);
  } else {
    console.error(`\nНепередбачувана помилка [${error.code || 'UNKNOWN'}]: ${error.message}`);
  }
  process.exit(1);
}