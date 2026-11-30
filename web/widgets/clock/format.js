/** "Battery 59% · charging" from a bridge battery reading; '' when there is none. */
export function batteryLine(b) {
  if (!b || typeof b.level !== 'number') return '';
  return 'Battery ' + b.level + '%' + (b.charging ? ' · charging' : '');
}
