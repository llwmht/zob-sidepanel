// WMO weather interpretation codes, as returned by Open-Meteo in `weather_code`.
// `icon` is a name from shared/icons.js.
const GROUPS = [
  [[0], 'Clear', 'sun'],
  [[1], 'Mostly clear', 'cloud-sun'],
  [[2], 'Partly cloudy', 'cloud-sun'],
  [[3], 'Cloudy', 'cloud'],
  [[45, 48], 'Fog', 'fog'],
  [[51, 53, 55, 56, 57], 'Drizzle', 'cloud-rain'],
  [[61, 63, 65], 'Rain', 'cloud-rain'],
  [[66, 67], 'Freezing rain', 'cloud-rain'],
  [[71, 73, 75, 77], 'Snow', 'snow'],
  [[80, 81, 82], 'Showers', 'cloud-rain'],
  [[85, 86], 'Snow showers', 'snow'],
  [[95, 96, 99], 'Thunderstorm', 'storm'],
];

export function describeCode(code) {
  for (const [codes, text, icon] of GROUPS) if (codes.includes(code)) return { text, icon };
  return { text: 'Unknown', icon: 'cloud' };
}
