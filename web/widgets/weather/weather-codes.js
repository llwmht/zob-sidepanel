// WMO weather interpretation codes, as returned by Open-Meteo in `weather_code`.
// `icon` is a name from shared/icons.js.
export const KINDS = ['sun', 'night', 'partly', 'partly-night', 'cloud', 'fog', 'drizzle', 'rain', 'sleet', 'snow', 'storm'];

// [codes, text, icon, day kind, night kind]
const GROUPS = [
  [[0], 'Clear', 'sun', 'sun', 'night'],
  [[1], 'Mostly clear', 'cloud-sun', 'partly', 'partly-night'],
  [[2], 'Partly cloudy', 'cloud-sun', 'partly', 'partly-night'],
  [[3], 'Cloudy', 'cloud', 'cloud'],
  [[45, 48], 'Fog', 'fog', 'fog'],
  [[51, 53, 55, 56, 57], 'Drizzle', 'cloud-rain', 'drizzle'],
  [[61, 63, 65], 'Rain', 'cloud-rain', 'rain'],
  [[66, 67], 'Freezing rain', 'cloud-rain', 'sleet'],
  [[71, 73, 75, 77], 'Snow', 'snow', 'snow'],
  [[80, 81, 82], 'Showers', 'cloud-rain', 'rain'],
  [[85, 86], 'Snow showers', 'snow', 'snow'],
  [[95, 96, 99], 'Thunderstorm', 'storm', 'storm'],
];

export function describeCode(code, isDay = true) {
  for (const [codes, text, icon, day, night = day] of GROUPS) {
    if (codes.includes(code)) return { text, icon, kind: isDay ? day : night };
  }
  return { text: 'Unknown', icon: 'cloud', kind: 'cloud' };
}
