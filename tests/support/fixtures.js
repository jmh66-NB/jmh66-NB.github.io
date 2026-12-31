function pad2(value) {
  return String(value).padStart(2, '0');
}

function addDays(dateStr, days) {
  const date = new Date(`${dateStr}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const START_DATE = '2026-12-21';
const RAIN_PATTERN = [0, 0, 5, 15, 30, 45, 60, 40, 20, 10, 5, 0];
const CODE_PATTERN = [0, 0, 1, 2, 2, 3, 61, 61, 3, 2, 1, 0];

const hourly = {
  time: [],
  temperature_2m: [],
  weather_code: [],
  precipitation_probability: [],
};

for (let i = 0; i < 48; i += 1) {
  const date = new Date(`${START_DATE}T00:00:00Z`);
  date.setUTCHours(date.getUTCHours() + i);
  hourly.time.push(`${date.toISOString().slice(0, 10)}T${pad2(date.getUTCHours())}:00`);
  hourly.temperature_2m.push(
    Math.round((2 + 6 * Math.sin(((i - 8) / 24) * Math.PI * 2)) * 10) / 10
  );
  hourly.weather_code.push(CODE_PATTERN[i % CODE_PATTERN.length]);
  hourly.precipitation_probability.push(RAIN_PATTERN[i % RAIN_PATTERN.length]);
}

const daily = {
  time: Array.from({ length: 7 }, (_, index) => addDays(START_DATE, index)),
  weather_code: [0, 1, 2, 3, 61, 80, 0],
  temperature_2m_max: [9, 10, 8, 7, 6, 8, 9],
  temperature_2m_min: [1, 0, 2, 3, 2, 1, 0],
  sunrise: [],
  sunset: [],
  precipitation_probability_max: [10, 20, 30, 40, 60, 50, 10],
  uv_index_max: [3.2, 2.1, 4.5, 1.2, 5.6, 2.8, 3.9],
};

for (const date of daily.time) {
  daily.sunrise.push(`${date}T07:30`);
  daily.sunset.push(`${date}T17:05`);
}

const forecast = {
  latitude: 39.9075,
  longitude: 116.39723,
  timezone: 'Asia/Shanghai',
  current: {
    time: `${START_DATE}T12:15`,
    interval: 900,
    temperature_2m: hourly.temperature_2m[12],
    relative_humidity_2m: 58,
    apparent_temperature: 4.1,
    is_day: 1,
    precipitation: 0,
    weather_code: 1,
    wind_speed_10m: 12.4,
    wind_direction_10m: 180,
    surface_pressure: 1016,
  },
  hourly,
  daily,
};

const air = {
  latitude: 39.9075,
  longitude: 116.39723,
  timezone: 'Asia/Shanghai',
  current: {
    time: `${START_DATE}T12:00`,
    interval: 3600,
    us_aqi: 73,
    pm2_5: 22.1,
    pm10: 35.4,
  },
};

const geocodingChengdu = {
  name: '成都',
  country: '中国',
  admin1: '四川',
  admin2: '成都市',
  latitude: 30.66667,
  longitude: 104.06667,
  timezone: 'Asia/Shanghai',
};

module.exports = {
  forecast,
  air,
  geocodingChengdu,
};
