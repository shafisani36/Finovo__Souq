import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, MapPin } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { PageHero } from '../../components/marketing/PageHero';
import { Button } from '../../components/ui/Button';
import { SelectField } from '../../components/ui/Field';
import { ErrorState, SkeletonBlock } from '../../components/ui/States';
import { useToast } from '../../components/ui/toast-context';
import { CITY_CENTRES, SAUDI_CITIES } from '../../config/app.config';
import { useAsync } from '../../hooks/useAsync';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { categoriesService } from '../../services/categories.service';
import { listingsService } from '../../services/listings.service';
import type { CityCount } from '../../types';
import { nearestCity } from '../../utils/geo';
import { formatNumber } from '../../utils/format';
import { t, tn } from '../../i18n';

const SAUDI_CENTRE: [number, number] = [23.9, 45.1];
const isKnownCity = (city: string): city is (typeof SAUDI_CITIES)[number] => (SAUDI_CITIES as readonly string[]).includes(city);
// Bigger circles for cities with more ads, but never so big that they cover each other
const radiusFor = (count: number, max: number) => 10 + Math.round(22 * Math.sqrt(count / Math.max(max, 1)));

const searchLink = (city: string, category: string) => `/search?${new URLSearchParams({ city, ...(category && { category }) })}`;

/** Live ads per city on a map; a city opens the search for it, and "Near me" finds the closest city */
export function MapPage() {
  useDocumentTitle(t('Ads on the map'));
  const navigate = useNavigate();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const category = searchParams.get('category') ?? '';
  const categories = useAsync(() => categoriesService.list(), []);
  const cities = useAsync(() => listingsService.cities(category || undefined), [category]);
  const [locating, setLocating] = useState(false);
  const mapNode = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);

  // The map is created once; markers are redrawn when the numbers change
  useEffect(() => {
    if (!mapNode.current || map.current) return undefined;
    const instance = L.map(mapNode.current, { center: SAUDI_CENTRE, zoom: 5, minZoom: 4, maxZoom: 12, scrollWheelZoom: false });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(instance);
    layer.current = L.layerGroup().addTo(instance);
    map.current = instance;
    return () => {
      instance.remove();
      map.current = null;
      layer.current = null;
    };
  }, []);

  useEffect(() => {
    const group = layer.current;
    if (!group || !cities.data) return;
    group.clearLayers();
    const max = Math.max(0, ...cities.data.map((c) => c.count));
    cities.data
      .filter((c): c is CityCount & { city: (typeof SAUDI_CITIES)[number] } => isKnownCity(c.city))
      .forEach(({ city, count }) => {
        const marker = L.circleMarker(CITY_CENTRES[city], { radius: radiusFor(count, max), className: 'map-city', weight: 2 });
        marker.bindTooltip(`${t(city)} · ${formatNumber(count)}`, { direction: 'top', className: 'map-city__tip' });
        marker.on('click', () => navigate(searchLink(city, category)));
        marker.addTo(group);
      });
  }, [cities.data, category, navigate]);

  const nearMe = () => {
    if (!('geolocation' in navigator)) {
      toast.show({ title: t('Your browser cannot share your location'), tone: 'error' });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const { city } = nearestCity([position.coords.latitude, position.coords.longitude]);
        navigate(searchLink(city, category));
      },
      () => {
        setLocating(false);
        toast.show({ title: t('Could not find your location'), message: t('Allow location access, or pick a city on the map.'), tone: 'error' });
      },
      { timeout: 10000, maximumAge: 10 * 60 * 1000 },
    );
  };

  const topCategories = (categories.data ?? []).filter((c) => c.depth === 0);
  const total = cities.data?.reduce((sum, c) => sum + c.count, 0) ?? 0;

  return (
    <>
      <PageHero eyebrow={t('Map')} title={t('Ads on the map')} text={t('See where ads are, then open a city to browse them. Your location is only used in your browser and is never sent to us.')} />
      <section className="section-lg">
        <div className="container map-page">
          <div className="map-page__toolbar card">
            <SelectField
              label={t('Category')}
              value={category}
              onChange={(value) => setSearchParams(value ? { category: value } : {}, { replace: true })}
              options={[{ value: '', label: t('All categories') }, ...topCategories.map((c) => ({ value: c.slug, label: c.name }))]}
            />
            <Button variant="primary" icon={<LocateFixed size={16} />} isLoading={locating} onClick={nearMe}>
              {t('Ads near me')}
            </Button>
          </div>

          <div className="map-page__layout">
            <div className="card map-page__map">
              <div ref={mapNode} className="map-page__canvas" role="application" aria-label={t('Map of ads by city')} />
            </div>
            <aside className="card map-page__list">
              <h2 className="card-title">{cities.data ? tn(total, '{count} live ad', '{count} live ads', { count: formatNumber(total) }) : t('Cities')}</h2>
              {cities.error ? (
                <ErrorState error={cities.error} onRetry={cities.reload} />
              ) : !cities.data ? (
                <SkeletonBlock height={240} />
              ) : cities.data.length === 0 ? (
                <p className="text-muted">{t('No live ads in this category yet.')}</p>
              ) : (
                <ul className="city-list">
                  {cities.data.map((c) => (
                    <li key={c.city}>
                      <Link to={searchLink(c.city, category)}>
                        <MapPin size={15} aria-hidden="true" />
                        <span>{t(c.city)}</span>
                        <span className="tabular city-list__count">{formatNumber(c.count)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </aside>
          </div>
        </div>
      </section>
    </>
  );
}
