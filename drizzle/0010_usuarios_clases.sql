-- Usuarios y clases (login y registro). Generada con drizzle-kit y depurada a mano:
-- sponsors y routes_theme_check ya los crean 0008/0009, que no actualizaron el snapshot.
-- Para Neon: npm run db:migrate (o pegar este SQL en el editor SQL de Neon).
CREATE TABLE "class_students" (
	"id" serial PRIMARY KEY NOT NULL,
	"class_id" integer NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"email" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "class_students_email_lower_check" CHECK ("class_students"."email" = lower("class_students"."email")),
	CONSTRAINT "class_students_name_check" CHECK (length(trim("class_students"."first_name")) > 0 and length(trim("class_students"."last_name")) > 0)
);
--> statement-breakpoint
CREATE TABLE "classes" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"teacher_id" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "classes_code_unique" UNIQUE("code"),
	CONSTRAINT "classes_code_check" CHECK ("classes"."code" ~ '^[A-Z0-9]{4,12}$'),
	CONSTRAINT "classes_name_check" CHECK (length(trim("classes"."name")) > 0)
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "password_hash" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "is_teacher" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "mode" text;--> statement-breakpoint
ALTER TABLE "class_students" ADD CONSTRAINT "class_students_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classes" ADD CONSTRAINT "classes_teacher_id_users_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "class_students_class_email_idx" ON "class_students" USING btree ("class_id","email");--> statement-breakpoint
CREATE INDEX "classes_teacher_idx" ON "classes" USING btree ("teacher_id");--> statement-breakpoint
UPDATE "users" SET "email" = lower("email");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_email_lower_check" CHECK ("users"."email" = lower("users"."email"));;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_mode_check" CHECK ("users"."mode" is null or "users"."mode" in ('aventura', 'descubridor', 'esencial', 'educativo'));