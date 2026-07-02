/**
 * SkyCast - Weather Forecast Web Application Script
 * Communicates with Open-Meteo Geocoding & Weather Forecast APIs.
 */

// Application State
let appState = {
    currentCity: 'Paris',
    latitude: 48.8566,
    longitude: 2.3522,
    timezone: 'Europe/Paris',
    unit: 'C', // 'C' or 'F'
    forecastData: null // Stores raw data for unit conversion offline
};

// WMO Weather Code Mappings (Weather code definitions from Open-Meteo)
const weatherMap = {
    0: { condition: 'Clear Sky', icon: 'sun', theme: 'theme-clear' },
    1: { condition: 'Mainly Clear', icon: 'cloud-sun', theme: 'theme-clear' },
    2: { condition: 'Partly Cloudy', icon: 'cloud-sun', theme: 'theme-cloudy' },
    3: { condition: 'Overcast', icon: 'cloud', theme: 'theme-cloudy' },
    45: { condition: 'Foggy', icon: 'cloud-fog', theme: 'theme-cloudy' },
    48: { condition: 'Depositing Rime Fog', icon: 'cloud-fog', theme: 'theme-cloudy' },
    51: { condition: 'Light Drizzle', icon: 'cloud-drizzle', theme: 'theme-rainy' },
    53: { condition: 'Moderate Drizzle', icon: 'cloud-drizzle', theme: 'theme-rainy' },
    55: { condition: 'Dense Drizzle', icon: 'cloud-drizzle', theme: 'theme-rainy' },
    56: { condition: 'Light Freezing Drizzle', icon: 'cloud-snow', theme: 'theme-snowy' },
    57: { condition: 'Dense Freezing Drizzle', icon: 'cloud-snow', theme: 'theme-snowy' },
    61: { condition: 'Slight Rain', icon: 'cloud-rain', theme: 'theme-rainy' },
    63: { condition: 'Moderate Rain', icon: 'cloud-rain', theme: 'theme-rainy' },
    65: { condition: 'Heavy Rain', icon: 'cloud-lightning', theme: 'theme-rainy' },
    66: { condition: 'Light Freezing Rain', icon: 'cloud-snow', theme: 'theme-snowy' },
    67: { condition: 'Heavy Freezing Rain', icon: 'cloud-snow', theme: 'theme-snowy' },
    71: { condition: 'Slight Snow Fall', icon: 'cloud-snow', theme: 'theme-snowy' },
    73: { condition: 'Moderate Snow Fall', icon: 'cloud-snow', theme: 'theme-snowy' },
    75: { condition: 'Heavy Snow Fall', icon: 'cloud-snow', theme: 'theme-snowy' },
    77: { condition: 'Snow Grains', icon: 'cloud-snow', theme: 'theme-snowy' },
    80: { condition: 'Slight Rain Showers', icon: 'cloud-rain', theme: 'theme-rainy' },
    81: { condition: 'Moderate Rain Showers', icon: 'cloud-rain', theme: 'theme-rainy' },
    82: { condition: 'Violent Rain Showers', icon: 'cloud-lightning', theme: 'theme-rainy' },
    85: { condition: 'Slight Snow Showers', icon: 'cloud-snow', theme: 'theme-snowy' },
    86: { condition: 'Heavy Snow Showers', icon: 'cloud-snow', theme: 'theme-snowy' },
    95: { condition: 'Thunderstorm', icon: 'cloud-lightning', theme: 'theme-stormy' },
    96: { condition: 'Thunderstorm with Slight Hail', icon: 'cloud-lightning', theme: 'theme-stormy' },
    99: { condition: 'Thunderstorm with Heavy Hail', icon: 'cloud-lightning', theme: 'theme-stormy' }
};

// DOM Element Selectors
const searchInput = document.getElementById('search-input');
const suggestionsList = document.getElementById('suggestions');
const searchForm = document.getElementById('search-form');
const cityText = document.getElementById('city-text');
const currentTimeSub = document.getElementById('current-time-sub');
const unitToggle = document.getElementById('unit-toggle');
const unitC = document.getElementById('unit-c');
const unitF = document.getElementById('unit-f');
const forecastGrid = document.getElementById('forecast-grid');
const skeletonContainer = document.getElementById('skeleton-container');
const errorContainer = document.getElementById('error-container');
const errorTitle = document.getElementById('error-title');
const errorMsg = document.getElementById('error-msg');
const geoButton = document.getElementById('geo-button');
const loadingOverlay = document.getElementById('loading-overlay');

// Debounce helper for autocomplete API calls
function debounce(func, delay) {
    let timeoutId;
    return function (...args) {
        clearTimeout(timeoutId);
        timeoutId = setTimeout(() => func.apply(this, args), delay);
    };
}

// Format raw ISO date into human-readable strings (e.g. "Tomorrow", "Friday, Jul 3")
function formatCardDate(dateStr, index) {
    const dateObj = new Date(dateStr);
    
    if (index === 0) return { label: 'Today', date: dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) };
    if (index === 1) return { label: 'Tomorrow', date: dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) };
    
    return {
        label: dateObj.toLocaleDateString('en-US', { weekday: 'long' }),
        date: dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    };
}

// Convert temperature Celsius to Fahrenheit
function celsiusToFahrenheit(c) {
    return Math.round((c * 9/5) + 32);
}

// Convert temperature based on active unit state
function formatTemp(tempC) {
    if (appState.unit === 'F') {
        return `${celsiusToFahrenheit(tempC)}°F`;
    }
    return `${Math.round(tempC)}°C`;
}

// Show/Hide Skeleton Loader States
function showSkeleton() {
    forecastGrid.style.display = 'none';
    skeletonContainer.classList.add('active');
}

function hideSkeleton() {
    skeletonContainer.classList.remove('active');
    forecastGrid.style.display = 'grid';
}

// Show/Hide Loading Overlay (Background action spinner)
function showLoadingOverlay() {
    loadingOverlay.classList.add('active');
}

function hideLoadingOverlay() {
    loadingOverlay.classList.remove('active');
}

// Show/Hide Error alerts
function showError(title, message) {
    errorTitle.textContent = title;
    errorMsg.textContent = message;
    forecastGrid.style.display = 'none';
    skeletonContainer.classList.remove('active');
    errorContainer.classList.add('active');
}

function hideError() {
    errorContainer.classList.remove('active');
}

// Update Local Time Display based on the target city timezone
function updateLocalTime(timezone) {
    try {
        const options = {
            timeZone: timezone,
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
            weekday: 'short',
            month: 'short',
            day: 'numeric'
        };
        const formatter = new Intl.DateTimeFormat('en-US', options);
        currentTimeSub.textContent = `Local Time: ${formatter.format(new Date())}`;
    } catch (e) {
        // Fallback if timezone string is invalid or unsupported
        currentTimeSub.textContent = `Local Time: ${new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}`;
    }
}

// Fetch 3-day weather forecast coordinates
async function fetchWeather(lat, lon, cityName, timezoneInput) {
    showSkeleton();
    hideError();
    
    try {
        const tz = timezoneInput || 'auto';
        const response = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,temperature_2m_min,relative_humidity_2m_max,wind_speed_10m_max,weather_code&timezone=${encodeURIComponent(tz)}`);
        
        if (!response.ok) {
            throw new Error(`Failed to fetch weather forecast: Status ${response.status}`);
        }
        
        const data = await response.json();
        
        // Cache data for offline unit transitions
        appState.forecastData = data.daily;
        appState.currentCity = cityName;
        appState.timezone = data.timezone || tz;
        
        renderForecast();
        
    } catch (error) {
        console.error('Error fetching weather:', error);
        showError('Network Error', 'Unable to retrieve weather data. Please check your internet connection or try again later.');
    } finally {
        hideSkeleton();
    }
}

// Get city suggestion elements from Open-Meteo Geocoding
async function handleSearchAutocomplete(query) {
    const cleanQuery = query.trim();
    if (cleanQuery.length < 2) {
        suggestionsList.innerHTML = '';
        suggestionsList.classList.remove('active');
        return;
    }
    
    try {
        const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanQuery)}&count=5&language=en&format=json`);
        if (!response.ok) return;
        
        const data = await response.json();
        
        if (!data.results || data.results.length === 0) {
            suggestionsList.innerHTML = '<li>No matches found</li>';
            suggestionsList.classList.add('active');
            return;
        }
        
        suggestionsList.innerHTML = '';
        data.results.forEach(city => {
            const countryText = city.country ? `, ${city.country}` : '';
            const adminText = city.admin1 ? `, ${city.admin1}` : '';
            
            const li = document.createElement('li');
            li.role = 'option';
            li.innerHTML = `
                <span>${city.name}<span class="country">${adminText}${countryText}</span></span>
            `;
            
            // On Click suggestion
            li.addEventListener('click', () => {
                const displayName = `${city.name}${countryText}`;
                searchInput.value = displayName;
                suggestionsList.classList.remove('active');
                
                appState.latitude = city.latitude;
                appState.longitude = city.longitude;
                appState.currentCity = displayName;
                appState.timezone = city.timezone;
                
                fetchWeather(city.latitude, city.longitude, displayName, city.timezone);
            });
            
            suggestionsList.appendChild(li);
        });
        suggestionsList.classList.add('active');
        
    } catch (err) {
        console.error('Autocomplete Geocoding Error:', err);
    }
}

// Direct Form Search Submit Handler
async function handleSearchSubmit() {
    const query = searchInput.value.trim();
    if (!query) return;
    
    suggestionsList.classList.remove('active');
    showSkeleton();
    hideError();
    
    try {
        const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=en&format=json`);
        if (!response.ok) {
            throw new Error('Geocoding service error');
        }
        
        const data = await response.json();
        
        if (!data.results || data.results.length === 0) {
            showError('Location Not Found', `We couldn't find "${query}". Please check the spelling and try again.`);
            return;
        }
        
        const city = data.results[0];
        const countryText = city.country ? `, ${city.country}` : '';
        const displayName = `${city.name}${countryText}`;
        
        appState.latitude = city.latitude;
        appState.longitude = city.longitude;
        appState.currentCity = displayName;
        appState.timezone = city.timezone;
        
        await fetchWeather(city.latitude, city.longitude, displayName, city.timezone);
        
    } catch (err) {
        console.error('Search submission error:', err);
        showError('Search Error', 'Something went wrong while looking up the city. Please try again.');
    } finally {
        hideSkeleton();
    }
}

// Geolocation coordinate resolution via Nominatim
async function handleGeolocate() {
    if (!navigator.geolocation) {
        alert('Geolocation is not supported by your browser.');
        return;
    }
    
    showLoadingOverlay();
    
    navigator.geolocation.getCurrentPosition(async (position) => {
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;
        
        let detectedCity = `Position: ${lat.toFixed(2)}, ${lon.toFixed(2)}`;
        let detectedTimezone = 'auto';
        
        try {
            // Attempt reverse lookup using OpenStreetMap Nominatim API
            const response = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json`, {
                headers: {
                    'User-Agent': 'SkyCastWeatherApp/1.0'
                }
            });
            if (response.ok) {
                const geoData = await response.json();
                if (geoData && geoData.address) {
                    const address = geoData.address;
                    const city = address.city || address.town || address.village || address.suburb;
                    const country = address.country;
                    if (city) {
                        detectedCity = country ? `${city}, ${country}` : city;
                    }
                }
            }
        } catch (err) {
            console.warn('Reverse Geocoding lookup failed, falling back to coordinates name:', err);
        }
        
        appState.latitude = lat;
        appState.longitude = lon;
        appState.currentCity = detectedCity;
        
        await fetchWeather(lat, lon, detectedCity, detectedTimezone);
        hideLoadingOverlay();
        
    }, (error) => {
        console.error('Geolocation Error:', error);
        hideLoadingOverlay();
        
        let message = 'Unable to access geolocation permissions.';
        if (error.code === error.PERMISSION_DENIED) {
            message = 'Geolocation request was denied. Please check location permissions in your browser.';
        } else if (error.code === error.POSITION_UNAVAILABLE) {
            message = 'Location information is unavailable.';
        } else if (error.code === error.TIMEOUT) {
            message = 'The request to get user location timed out.';
        }
        alert(message);
    }, {
        timeout: 10000,
        maximumAge: 60000
    });
}

// Render dynamic elements to the page
function renderForecast() {
    if (!appState.forecastData) return;
    
    const data = appState.forecastData;
    cityText.textContent = appState.currentCity;
    updateLocalTime(appState.timezone);
    
    // Clear display grid
    forecastGrid.innerHTML = '';
    
    // We only need the next 3 days' forecast
    for (let i = 0; i < 3; i++) {
        const dateStr = data.time[i];
        const maxTemp = data.temperature_2m_max[i];
        const minTemp = data.temperature_2m_min[i];
        const wmoCode = data.weather_code[i];
        const humidity = data.relative_humidity_2m_max[i];
        const windSpeed = data.wind_speed_10m_max[i];
        
        // Fetch matching weather metrics
        const codeMap = weatherMap[wmoCode] || { condition: 'Unknown', icon: 'help-circle', theme: 'theme-clear' };
        
        // Apply background gradient dynamic styling based on Day 1 (Today's) weather
        if (i === 0) {
            // Reset background themes
            document.body.className = '';
            document.body.classList.add(codeMap.theme);
        }
        
        const dateDetails = formatCardDate(dateStr, i);
        
        // Build card HTML structure
        const card = document.createElement('article');
        card.className = 'forecast-card';
        card.innerHTML = `
            <div class="card-day-tag">${dateDetails.label}</div>
            <div class="card-date">${dateDetails.date}</div>
            <div class="card-weather-icon" title="${codeMap.condition}">
                <i data-lucide="${codeMap.icon}"></i>
            </div>
            <div class="card-condition">${codeMap.condition}</div>
            
            <div class="card-temps">
                <span class="temp-max" aria-label="Maximum Temperature">${formatTemp(maxTemp)}</span>
                <span class="temp-min" aria-label="Minimum Temperature">${formatTemp(minTemp)}</span>
            </div>
            
            <div class="card-divider"></div>
            
            <div class="card-metrics">
                <div class="metric-item">
                    <div class="metric-icon-wrapper" aria-hidden="true">
                        <i data-lucide="droplet"></i>
                    </div>
                    <span class="metric-value">${humidity}%</span>
                    <span class="metric-label">Humidity</span>
                </div>
                
                <div class="metric-item">
                    <div class="metric-icon-wrapper" aria-hidden="true">
                        <i data-lucide="wind"></i>
                    </div>
                    <span class="metric-value">${Math.round(windSpeed)} km/h</span>
                    <span class="metric-label">Wind</span>
                </div>
            </div>
        `;
        
        forecastGrid.appendChild(card);
    }
    
    // Refresh SVG elements with Lucide library parser
    lucide.createIcons();
}

// Unit state slider updates
function setUnit(newUnit) {
    if (appState.unit === newUnit) return;
    
    appState.unit = newUnit;
    
    if (newUnit === 'F') {
        unitToggle.classList.add('factive');
        unitC.classList.remove('active');
        unitF.classList.add('active');
    } else {
        unitToggle.classList.remove('factive');
        unitF.classList.remove('active');
        unitC.classList.add('active');
    }
    
    // Quick re-render without hitting endpoints
    renderForecast();
}

// Wire-up Event Listeners
function setupEventListeners() {
    // Autocomplete on keyboard typing inputs
    searchInput.addEventListener('input', debounce((e) => {
        handleSearchAutocomplete(e.target.value);
    }, 300));
    
    // Direct submit search button triggers
    searchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        handleSearchSubmit();
    });
    
    // Hide suggestions list when clicking outside elements
    document.addEventListener('click', (e) => {
        if (!searchInput.contains(e.target) && !suggestionsList.contains(e.target)) {
            suggestionsList.classList.remove('active');
        }
    });
    
    // Geolocation detector button clicks
    geoButton.addEventListener('click', handleGeolocate);
    
    // Temperature Unit toggler clicks
    unitToggle.addEventListener('click', () => {
        if (appState.unit === 'C') {
            setUnit('F');
        } else {
            setUnit('C');
        }
    });
    
    // Support keyboard activation on unit toggle button
    unitToggle.addEventListener('keydown', (e) => {
        if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            if (appState.unit === 'C') {
                setUnit('F');
            } else {
                setUnit('C');
            }
        }
    });
}

// App Initialization Entrypoint
function init() {
    setupEventListeners();
    
    // Load default city data on startup (Paris)
    fetchWeather(appState.latitude, appState.longitude, appState.currentCity, appState.timezone);
}

// Run initial configurations
document.addEventListener('DOMContentLoaded', init);
