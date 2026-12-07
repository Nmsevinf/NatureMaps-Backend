CREATE TABLE "student_plants" (
	"id" serial PRIMARY KEY NOT NULL,
	"class_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"stop_position" integer,
	"scientific_name" text NOT NULL,
	"common_name" text,
	"species_id" integer,
	"method" text NOT NULL,
	"found_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "student_plants_method_check" CHECK ("student_plants"."method" in ('foto', 'observacion', 'demo')),
	CONSTRAINT "student_plants_name_check" CHECK (length(trim("student_plants"."scientific_name")) > 0)
);
--> statement-breakpoint
ALTER TABLE "student_plants" ADD CONSTRAINT "student_plants_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_plants" ADD CONSTRAINT "student_plants_student_id_class_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."class_students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_plants" ADD CONSTRAINT "student_plants_species_id_species_id_fk" FOREIGN KEY ("species_id") REFERENCES "public"."species"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "student_plants_student_stop_idx" ON "student_plants" USING btree ("student_id","stop_position");--> statement-breakpoint
CREATE UNIQUE INDEX "student_plants_student_name_idx" ON "student_plants" USING btree ("student_id","scientific_name") WHERE "student_plants"."stop_position" is null;--> statement-breakpoint
CREATE INDEX "student_plants_class_idx" ON "student_plants" USING btree ("class_id");