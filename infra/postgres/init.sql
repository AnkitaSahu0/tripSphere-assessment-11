CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TYPE app_role AS ENUM ('traveler', 'manager', 'support', 'admin');
CREATE TYPE booking_status AS ENUM ('held', 'confirmed', 'cancelled', 'expired');
CREATE TYPE payment_status AS ENUM ('pending', 'paid', 'failed', 'refunded');

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL, full_name TEXT NOT NULL, role app_role NOT NULL DEFAULT 'traveler',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE refresh_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE, expires_at TIMESTAMPTZ NOT NULL, revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE properties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  city TEXT NOT NULL, country TEXT NOT NULL, region TEXT NOT NULL,
  description TEXT NOT NULL, hero_image TEXT NOT NULL, rating NUMERIC(2,1) NOT NULL DEFAULT 4.7 CHECK (rating BETWEEN 0 AND 5),
  review_count INTEGER NOT NULL DEFAULT 0 CHECK (review_count >= 0),
  tags TEXT[] NOT NULL DEFAULT '{}', amenities TEXT[] NOT NULL DEFAULT '{}',
  lat NUMERIC(9,6), lon NUMERIC(9,6), manager_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE room_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  name TEXT NOT NULL, description TEXT NOT NULL, max_guests INTEGER NOT NULL CHECK (max_guests > 0),
  bed_label TEXT NOT NULL, inventory_count INTEGER NOT NULL CHECK (inventory_count > 0),
  base_rate NUMERIC(12,2) NOT NULL CHECK (base_rate >= 0), currency CHAR(3) NOT NULL DEFAULT 'USD',
  UNIQUE (property_id, name)
);
CREATE TABLE rate_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), room_type_id UUID NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
  name TEXT NOT NULL, nightly_adjustment NUMERIC(12,2) NOT NULL DEFAULT 0,
  refundable BOOLEAN NOT NULL DEFAULT true, free_cancellation_hours INTEGER NOT NULL DEFAULT 48 CHECK (free_cancellation_hours >= 0),
  cancellation_fee_percent NUMERIC(5,4) NOT NULL DEFAULT 1 CHECK (cancellation_fee_percent BETWEEN 0 AND 1),
  active BOOLEAN NOT NULL DEFAULT true, UNIQUE (room_type_id, name)
);
CREATE INDEX active_rate_plans_idx ON rate_plans(room_type_id) WHERE active;
CREATE TABLE inventory_days (
  room_type_id UUID NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
  stay_date DATE NOT NULL, available_count INTEGER NOT NULL CHECK (available_count >= 0),
  rate_override NUMERIC(12,2) CHECK (rate_override >= 0),
  PRIMARY KEY (room_type_id, stay_date)
);
CREATE TABLE reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), reference TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id), property_id UUID NOT NULL REFERENCES properties(id),
  room_type_id UUID NOT NULL REFERENCES room_types(id), rate_plan_id UUID NOT NULL REFERENCES rate_plans(id), check_in DATE NOT NULL, check_out DATE NOT NULL,
  guest_count INTEGER NOT NULL CHECK (guest_count > 0), status booking_status NOT NULL,
  total NUMERIC(12,2) NOT NULL CHECK (total >= 0), currency CHAR(3) NOT NULL,
  guest_name TEXT NOT NULL, guest_email TEXT NOT NULL, hold_expires_at TIMESTAMPTZ,
  cancellation_policy JSONB NOT NULL DEFAULT '{}', idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (check_out > check_in)
);
CREATE INDEX reservations_room_dates_idx ON reservations(room_type_id, check_in, check_out) WHERE status IN ('held','confirmed');
CREATE INDEX reservations_user_created_idx ON reservations(user_id, created_at DESC);
CREATE INDEX properties_city_idx ON properties(city);
CREATE TABLE payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), reservation_id UUID NOT NULL REFERENCES reservations(id),
  provider TEXT NOT NULL, provider_reference TEXT, amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  currency CHAR(3) NOT NULL, status payment_status NOT NULL DEFAULT 'pending',
  idempotency_key TEXT NOT NULL UNIQUE, failure_reason TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(provider, provider_reference)
);
CREATE TABLE refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), payment_id UUID NOT NULL REFERENCES payments(id),
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0), currency CHAR(3) NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','succeeded','failed')) DEFAULT 'succeeded',
  reason TEXT NOT NULL, idempotency_key TEXT NOT NULL UNIQUE, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id),
  reservation_id UUID REFERENCES reservations(id), channel TEXT NOT NULL, subject TEXT NOT NULL,
  body TEXT NOT NULL, sent_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE audit_events (
  id BIGSERIAL PRIMARY KEY, actor_id UUID REFERENCES users(id), entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL, action TEXT NOT NULL, request_id TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE payment_webhook_events (
  event_id TEXT PRIMARY KEY, provider TEXT NOT NULL, payload_hash TEXT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(), processed_at TIMESTAMPTZ
);

INSERT INTO properties (slug,name,city,country,region,description,hero_image,rating,review_count,tags,amenities,lat,lon) VALUES
('casa-marea','Casa Marea','Amalfi','Italy','Amalfi Coast','A sunlit hideaway above the water, with quiet terraces, a small garden and a table worth lingering at.','https://images.unsplash.com/photo-1533105079780-92b9be482077?auto=format&fit=crop&w=1500&q=85',4.92,284,ARRAY['Sea view','Boutique','Breakfast'],ARRAY['Sea view','Breakfast','Pool','Terrace','Free Wi-Fi'],40.6281,14.4840),
('atelier-saint-germain','Atelier Saint-Germain','Paris','France','Left Bank','An intimate address on a leafy street, where Parisian antiques meet clean, thoughtful design.','https://images.unsplash.com/photo-1502602898657-3e91760cbb34?auto=format&fit=crop&w=1500&q=85',4.88,196,ARRAY['Design-led','Walkable','City'],ARRAY['Breakfast','Bar','Concierge','Free Wi-Fi'],48.8534,2.3337),
('casa-luz','Casa Luz','Lisbon','Portugal','Alfama','Old-world tile, open doors and a rooftop made for watching the city turn gold at the end of the day.','https://images.unsplash.com/photo-1555881400-74d7acaacd8b?auto=format&fit=crop&w=1500&q=85',4.86,152,ARRAY['Rooftop','Historic','City'],ARRAY['Rooftop','Breakfast','Air conditioning','Free Wi-Fi'],38.7110,-9.1290),
('the-cedar-house','The Cedar House','Ubud','Indonesia','Bali','A calm collection of timber villas tucked into the green, with a private plunge pool and warm local hospitality.','https://images.unsplash.com/photo-1530789253388-582c481c54b0?auto=format&fit=crop&w=1500&q=85',4.95,318,ARRAY['Private pool','Nature','Wellness'],ARRAY['Private pool','Spa','Garden','Breakfast','Airport transfer'],-8.5069,115.2625),
('shoreline-studio','Shoreline Studio','Tulum','Mexico','Riviera Maya','Barefoot mornings, open-air rooms and a palm-shaded path straight to the Caribbean.','https://images.unsplash.com/photo-1510414842594-a61c69b5ae57?auto=format&fit=crop&w=1500&q=85',4.81,227,ARRAY['Beachfront','Slow stay','Couples'],ARRAY['Beach access','Restaurant','Bikes','Free Wi-Fi'],20.2114,-87.4654),
('northlight-lodge','Northlight Lodge','Reykjavik','Iceland','Capital Region','A warm, quiet base with a Nordic point of view, close to the harbour and the city’s best kitchens.','https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=1500&q=85',4.89,174,ARRAY['Nordic design','City','Nature'],ARRAY['Sauna','Restaurant','Parking','Free Wi-Fi'],64.1466,-21.9426);

INSERT INTO room_types(property_id,name,description,max_guests,bed_label,inventory_count,base_rate,currency)
SELECT p.id, r.name, r.description, r.guests, r.bed, r.inventory, r.rate, 'USD'
FROM properties p JOIN (VALUES
('casa-marea','Terrace Suite','A bright suite with a private terrace and an uninterrupted slice of sea.',2,'King bed',4,420.00),
('casa-marea','Garden Room','A peaceful room opening to the lemon garden.',2,'Queen bed',3,295.00),
('atelier-saint-germain','Courtyard King','A quietly elegant room facing the hotel’s planted courtyard.',2,'King bed',5,310.00),
('atelier-saint-germain','Parisian Suite','A generous corner suite with a separate sitting room.',3,'King bed + sofa',2,465.00),
('casa-luz','Miradouro Room','An airy room with a balcony looking across the tiled rooftops.',2,'Queen bed',4,225.00),
('casa-luz','Alfama Suite','A spacious suite with a private roof terrace.',3,'King bed + sofa',2,340.00),
('the-cedar-house','Canopy Villa','A secluded timber villa with a private plunge pool.',2,'King bed',6,380.00),
('the-cedar-house','Family Pavilion','A two-bedroom pavilion looking out into the rice fields.',4,'Two king beds',2,560.00),
('shoreline-studio','Sea House','A breezy beachfront suite with a shaded hammock terrace.',2,'King bed',5,335.00),
('shoreline-studio','Palm Casita','A relaxed private casita a few steps from the sand.',2,'Queen bed',4,250.00),
('northlight-lodge','Harbour King','A warm, minimalist room with views towards the old harbour.',2,'King bed',5,275.00),
('northlight-lodge','Northern Suite','A spacious suite with a soaking tub and lounge corner.',3,'King bed + sofa',2,410.00)
) AS r(slug,name,description,guests,bed,inventory,rate) ON r.slug=p.slug;

INSERT INTO rate_plans(room_type_id,name,nightly_adjustment,refundable,free_cancellation_hours,cancellation_fee_percent)
SELECT id,'Flexible stay',0,true,48,1 FROM room_types;

INSERT INTO inventory_days(room_type_id,stay_date,available_count,rate_override)
SELECT rt.id, d::date, rt.inventory_count, NULL FROM room_types rt
CROSS JOIN generate_series(CURRENT_DATE, CURRENT_DATE + INTERVAL '400 days', INTERVAL '1 day') d;
