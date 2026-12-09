"use client";

import { useEffect } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useFieldArray, useForm, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import type { SetAssignmentData } from "@headless-lms/sdk";

import { Field } from "@/components/forms/field";
import { SettingsSection } from "@/components/forms/settings-section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { saveAssignment } from "./actions";

const level = z.object({
  label: z.string().trim().min(1, "Enter a level name.").max(120),
  description: z.string().trim().min(1, "Describe this level.").max(2000),
  points: z.number().int("Enter a whole number.").min(0).max(10000),
});
const schema = z.object({
  instructions: z.string().trim().min(1, "Enter assignment instructions.").max(20000),
  due: z.string(),
  criteria: z
    .array(
      z.object({
        label: z.string().trim().min(1, "Enter a criterion name.").max(120),
        levels: z.array(level).min(2).max(10),
      }),
    )
    .min(1)
    .max(30),
});
type Values = z.infer<typeof schema>;
type Assignment = SetAssignmentData["body"];
const emptyLevel = { label: "", description: "", points: 0 };
const emptyCriterion = { label: "", levels: [emptyLevel, emptyLevel] };

function localDateTime(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function RubricCriterion({
  form,
  index,
  remove,
}: {
  form: UseFormReturn<Values>;
  index: number;
  remove?: () => void;
}) {
  const {
    register,
    formState: { errors },
  } = form;
  const key = `criteria.${index}` as const;
  const levels = useFieldArray({ control: form.control, name: `${key}.levels` });
  const error = errors.criteria?.[index];
  return (
    <fieldset className="flex flex-col gap-4 border-t border-line pt-3">
      <legend className="text-sm font-semibold">Criterion {index + 1}</legend>
      <Field id={`${key}.label`} label="Criterion name" required error={error?.label?.message}>
        <Input id={`${key}.label`} {...register(`${key}.label`)} />
      </Field>
      {levels.fields.map((field, i) => {
        const name = `${key}.levels.${i}` as const;
        const entry = error?.levels?.[i];
        return (
          <div key={field.id} className="flex flex-col gap-3">
            <p className="text-sm font-medium text-ink-2">Performance level {i + 1}</p>
            <div className="grid grid-cols-2 gap-3">
              <Field id={`${name}.label`} label="Level name" required error={entry?.label?.message}>
                <Input id={`${name}.label`} {...register(`${name}.label`)} />
              </Field>
              <Field
                id={`${name}.points`}
                label="Fixed points"
                required
                error={entry?.points?.message}
              >
                <Input
                  id={`${name}.points`}
                  type="number"
                  min={0}
                  {...register(`${name}.points`, { valueAsNumber: true })}
                />
              </Field>
            </div>
            <Field
              id={`${name}.description`}
              label="What work at this level demonstrates"
              required
              error={entry?.description?.message}
            >
              <Textarea id={`${name}.description`} {...register(`${name}.description`)} />
            </Field>
            {levels.fields.length > 2 && (
              <Button variant="ghost" type="button" onClick={() => levels.remove(i)}>
                Remove level {i + 1}
              </Button>
            )}
          </div>
        );
      })}
      <div className="flex gap-3">
        {levels.fields.length < 10 && (
          <Button variant="ghost" type="button" onClick={() => levels.append(emptyLevel)}>
            Add level
          </Button>
        )}
        {remove && (
          <Button variant="ghost" type="button" onClick={remove}>
            Remove criterion
          </Button>
        )}
      </div>
    </fieldset>
  );
}

export function AssignmentForm({
  activityId,
  assignment,
}: {
  activityId: string;
  assignment?: Assignment;
}) {
  const router = useRouter();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      instructions: assignment?.instructions ?? "",
      due: "",
      criteria: assignment?.criteria ?? [emptyCriterion],
    },
  });
  const {
    register,
    formState: { errors, isSubmitting },
    reset,
    setValue,
  } = form;
  const criteria = useFieldArray({ control: form.control, name: "criteria" });
  const savedDue = assignment?.dueAt;
  useEffect(() => {
    setValue("due", localDateTime(savedDue));
  }, [savedDue, setValue]);

  async function submit(values: Values) {
    try {
      await saveAssignment(activityId, {
        instructions: values.instructions,
        dueAt: values.due ? new Date(values.due).toISOString() : null,
        criteria: values.criteria,
      });
      reset(values);
      toast.success("Assignment saved");
      router.refresh();
    } catch (error) {
      unstable_rethrow(error);
      toast.error("Couldn't save assignment", {
        description: error instanceof Error ? error.message : undefined,
      });
    }
  }

  return (
    <form onSubmit={form.handleSubmit(submit)} noValidate>
      <SettingsSection
        title="Assignment brief and rubric"
        description="Set what students submit and how you will grade it."
        footer={
          <Button variant="primary" type="submit" disabled={isSubmitting}>
            Save assignment
          </Button>
        }
      >
        <Field
          id="assignment-instructions"
          label="Instructions"
          required
          error={errors.instructions?.message}
        >
          <Textarea id="assignment-instructions" rows={6} {...register("instructions")} />
        </Field>
        <Field
          id="assignment-due"
          label="Due date"
          hint="Uses your browser’s time zone. Work arriving after this time is marked late."
        >
          <Input id="assignment-due" type="datetime-local" {...register("due")} />
        </Field>
        {criteria.fields.map((field, i) => (
          <RubricCriterion
            key={field.id}
            index={i}
            form={form}
            remove={criteria.fields.length > 1 ? () => criteria.remove(i) : undefined}
          />
        ))}
        {criteria.fields.length < 30 && (
          <Button variant="ghost" type="button" onClick={() => criteria.append(emptyCriterion)}>
            Add criterion
          </Button>
        )}
      </SettingsSection>
    </form>
  );
}
