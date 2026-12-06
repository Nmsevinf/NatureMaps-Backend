-- Modo educativo (NM-31): curso y ruta de cada clase, y resultados del test final.
-- Para Neon: npm run db:migrate (o pegar este SQL en el editor SQL de Neon).
CREATE TABLE "test_attempts" (
	"id" serial PRIMARY KEY NOT NULL,
	"class_id" integer NOT NULL,
	"student_id" integer NOT NULL,
	"correct" integer NOT NULL,
	"total" integer NOT NULL,
	"duration_seconds" integer,
	"answers" jsonb NOT NULL,
	"finished_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "test_attempts_score_check" CHECK ("test_attempts"."total" > 0 and "test_attempts"."correct" >= 0 and "test_attempts"."correct" <= "test_attempts"."total")
);
--> statement-breakpoint
ALTER TABLE "classes" ADD COLUMN "course" text;--> statement-breakpoint
ALTER TABLE "classes" ADD COLUMN "route_id" integer;--> statement-breakpoint
ALTER TABLE "test_attempts" ADD CONSTRAINT "test_attempts_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_attempts" ADD CONSTRAINT "test_attempts_student_id_class_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."class_students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "test_attempts_student_idx" ON "test_attempts" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX "test_attempts_class_idx" ON "test_attempts" USING btree ("class_id");--> statement-breakpoint
ALTER TABLE "classes" ADD CONSTRAINT "classes_route_id_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."routes"("id") ON DELETE set null ON UPDATE no action;