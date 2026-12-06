-- Aceptación de las condiciones de uso y la política de privacidad en el registro.
-- Generada con drizzle-kit y depurada a mano: las columnas user_id/origen de routes y
-- routes_origin_check ya los crean 0010/0011, que no actualizaron el snapshot.
-- Para Neon: npm run db:migrate (o pegar este SQL en el editor SQL de Neon).
ALTER TABLE "users" ADD COLUMN "terms_accepted_at" timestamp;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "terms_version" text;
