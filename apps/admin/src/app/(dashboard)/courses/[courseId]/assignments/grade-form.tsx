"use client";

import { useTransition } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { z } from "zod";
import type { ListAssignmentSubmissionsResponse } from "@headless-lms/sdk";
import { Field } from "@/components/forms/field";
import { SettingsSection } from "@/components/forms/settings-section";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { openAssignmentAttempt, saveAssignmentGrade } from "./actions";

const schema = z.object({
  selections: z.array(z.string().min(1, "Select a performance level.")),
  feedback: z.string().trim().max(20000),
});
type Values = z.infer<typeof schema>;
type Attempt = ListAssignmentSubmissionsResponse[number];
type Props = { activityId: string; attempt: Attempt };

export function GradeForm({ activityId, attempt }: Props) {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      selections: attempt.assignment.criteria.map((_, i) =>
        attempt.grade ? String(attempt.grade.selections[i]) : "",
      ),
      feedback: attempt.grade?.feedback ?? "",
    },
  });

  const submit = (release: boolean) =>
    handleSubmit(async ({ selections, feedback }) => {
      if (release && !feedback) {
        setError("feedback", { message: "Add written feedback before releasing the grade." });
        return;
      }
      try {
        await saveAssignmentGrade(activityId, attempt.orgUserId, attempt.attempt, {
          selections: selections.map(Number),
          feedback,
          release,
          revision: attempt.revision,
        });
        toast.success(release ? "Grade released" : "Draft saved");
        router.refresh();
      } catch (error) {
        unstable_rethrow(error);
        toast.error("Couldn't save grade", {
          description: error instanceof Error ? error.message : undefined,
        });
      }
    });

  return (
    <form onSubmit={submit(false)} noValidate>
      <SettingsSection
        title="Grade this attempt"
        footer={
          <>
            <Button type="submit" variant="ghost" disabled={isSubmitting}>
              Save draft
            </Button>
            <Button type="button" variant="primary" disabled={isSubmitting} onClick={submit(true)}>
              Release grade
            </Button>
          </>
        }
      >
        {attempt.assignment.criteria.map((criterion, i) => {
          const id = `grade-${attempt.orgUserId}-${attempt.attempt}-${i}`;
          return (
            <Field
              key={i}
              id={id}
              label={criterion.label}
              required
              error={errors.selections?.[i]?.message}
              hint={criterion.levels
                .map((level) => `${level.label}: ${level.description}`)
                .join(" · ")}
            >
              <select
                id={id}
                className="h-9 rounded-md border border-line bg-surface px-3 text-sm text-ink"
                {...register(`selections.${i}`)}
              >
                <option value="">Select level</option>
                {criterion.levels.map((level, index) => (
                  <option key={index} value={index}>
                    {level.label} ({level.points} points)
                  </option>
                ))}
              </select>
            </Field>
          );
        })}
        <Field
          id={`feedback-${attempt.orgUserId}-${attempt.attempt}`}
          label="Written feedback"
          error={errors.feedback?.message}
        >
          <Textarea
            id={`feedback-${attempt.orgUserId}-${attempt.attempt}`}
            rows={4}
            {...register("feedback")}
          />
        </Field>
      </SettingsSection>
    </form>
  );
}

export function ReopenAttempt({ activityId, attempt }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div>
      <Button
        type="button"
        variant="ghost"
        disabled={pending}
        onClick={() =>
          start(async () => {
            try {
              await openAssignmentAttempt(activityId, attempt.orgUserId, attempt.attempt);
              toast.success("Another attempt is open");
              router.refresh();
            } catch (error) {
              unstable_rethrow(error);
              toast.error("Couldn't open another attempt", {
                description: error instanceof Error ? error.message : undefined,
              });
            }
          })
        }
      >
        Open another attempt
      </Button>
    </div>
  );
}
