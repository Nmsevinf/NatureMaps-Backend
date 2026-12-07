-- Test final del modo educativo (NM-33): banco de preguntas, preguntas elegidas por clase y
-- fecha de publicación del test. Para Neon: npm run db:migrate (o pegar este SQL en el editor SQL).
CREATE TABLE "class_test_questions" (
	"class_id" integer NOT NULL,
	"question_id" integer NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "class_test_questions_class_id_question_id_pk" PRIMARY KEY("class_id","question_id")
);
--> statement-breakpoint
CREATE TABLE "edu_questions" (
	"id" serial PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"level" text NOT NULL,
	"prompt" text NOT NULL,
	"options" jsonb NOT NULL,
	"correct_index" integer NOT NULL,
	"explanation" text,
	"template_key" text,
	"teacher_id" integer,
	"class_id" integer,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "edu_questions_type_check" CHECK ("edu_questions"."type" in ('multiple', 'true_false')),
	CONSTRAINT "edu_questions_level_check" CHECK ("edu_questions"."level" in ('basico', 'medio', 'avanzado')),
	CONSTRAINT "edu_questions_options_check" CHECK (jsonb_typeof("edu_questions"."options") = 'array' and jsonb_array_length("edu_questions"."options") between 2 and 5 and "edu_questions"."correct_index" >= 0 and "edu_questions"."correct_index" < jsonb_array_length("edu_questions"."options")),
	CONSTRAINT "edu_questions_prompt_check" CHECK (length(trim("edu_questions"."prompt")) > 0)
);
--> statement-breakpoint
ALTER TABLE "classes" ADD COLUMN "test_published_at" timestamp;--> statement-breakpoint
ALTER TABLE "class_test_questions" ADD CONSTRAINT "class_test_questions_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_test_questions" ADD CONSTRAINT "class_test_questions_question_id_edu_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."edu_questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edu_questions" ADD CONSTRAINT "edu_questions_teacher_id_users_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edu_questions" ADD CONSTRAINT "edu_questions_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "class_test_questions_class_idx" ON "class_test_questions" USING btree ("class_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "edu_questions_template_key_idx" ON "edu_questions" USING btree ("template_key");--> statement-breakpoint
CREATE INDEX "edu_questions_teacher_idx" ON "edu_questions" USING btree ("teacher_id");