"use client";

import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { z } from "zod";
import { Assets, Assignments, type GetMyAssignmentResponse } from "@headless-lms/sdk";

import { ensureClientSdk } from "@/lib/api/client-sdk";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";

const schema = z
  .object({
    text: z.string().trim().max(50000),
    files: z.array(z.instanceof(File)).max(10, "Attach up to 10 files."),
  })
  .refine((values) => values.text || values.files.length, {
    path: ["text"],
    message: "Write an answer or attach a file.",
  });
type Values = z.infer<typeof schema>;

function message(error: unknown) {
  return error instanceof Error ? error.message : "Please try again.";
}

async function upload(file: File) {
  const ticket = await Assets.requestUpload({
    filename: file.name,
    contentType: file.type || "application/octet-stream",
    source: "member",
    assignmentOnly: true,
  });
  const stored = await fetch(ticket.uploadUrl, {
    method: ticket.method,
    headers: ticket.headers,
    body: file,
  });
  if (!stored.ok) throw new Error(`Couldn't upload ${file.name}.`);
  const confirmed = await Assets.confirmAsset({ assetId: ticket.asset.id });
  if (confirmed.status !== "ready") throw new Error(`Couldn't confirm ${file.name}.`);
  return confirmed.id;
}

export function AssignmentPanel({
  activityId,
  onSubmitted,
}: {
  activityId: string;
  onSubmitted: () => void;
}) {
  const [view, setView] = useState<GetMyAssignmentResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const requestKey = useRef<string | null>(null);
  const confirmed = useRef(new Map<File, string>());
  const fileInput = useRef<HTMLInputElement>(null);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { text: "", files: [] },
  });

  useEffect(() => {
    let current = true;
    ensureClientSdk();
    void Assignments.getMyAssignment({ activityId }).then(
      (data) => {
        if (current) setView(data);
      },
      (failure) => {
        if (current) setError(message(failure));
      },
    );
    return () => {
      current = false;
    };
  }, [activityId, loadAttempt]);

  async function submit(values: Values) {
    if (!view?.nextAttempt) return;
    setError(null);
    requestKey.current ??= crypto.randomUUID();
    try {
      const assetIds: string[] = [];
      for (const file of values.files) {
        const id = confirmed.current.get(file) ?? (await upload(file));
        confirmed.current.set(file, id);
        assetIds.push(id);
      }
      const result = await Assignments.submitAssignment({
        activityId,
        attempt: view.nextAttempt,
        requestId: requestKey.current,
        text: values.text,
        assetIds,
      });
      setView(result);
      onSubmitted();
      requestKey.current = null;
      confirmed.current.clear();
      form.reset();
      if (fileInput.current) fileInput.current.value = "";
    } catch (failure) {
      setError(message(failure));
    }
  }

  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-5 px-6 py-8">
      <h2 className="text-xl font-semibold text-ink">Assignment</h2>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {!view &&
        (error ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setError(null);
              setLoadAttempt((n) => n + 1);
            }}
          >
            Try again
          </Button>
        ) : (
          <p role="status">Loading assignment…</p>
        ))}
      {view && (
        <>
          <p className="whitespace-pre-wrap text-ink-2">{view.assignment.instructions}</p>
          {view.assignment.dueAt && (
            <p className="text-sm text-ink-3">
              Due{" "}
              <time dateTime={view.assignment.dueAt}>
                {new Date(view.assignment.dueAt).toLocaleString()}
              </time>
            </p>
          )}
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-ink">Rubric</summary>
            <dl className="flex flex-col gap-3 py-3">
              {view.assignment.criteria.map((criterion, index) => (
                <div key={index}>
                  <dt className="font-medium text-ink">{criterion.label}</dt>
                  {criterion.levels.map((level, i) => (
                    <dd key={i} className="text-sm text-ink-2">
                      {level.label} ({level.points} points) · {level.description}
                    </dd>
                  ))}
                </div>
              ))}
            </dl>
          </details>
          {view.attempts.map((attempt) => (
            <section
              key={attempt.attempt}
              className="flex flex-col gap-2 border-t border-line pt-4"
            >
              <h3 className="font-semibold text-ink">Attempt {attempt.attempt}</h3>
              <p className="text-sm text-ink-3">
                {attempt.late ? "Submitted late" : "Submitted"}
                {attempt.submittedAt && (
                  <>
                    {" "}
                    ·{" "}
                    <time dateTime={attempt.submittedAt}>
                      {new Date(attempt.submittedAt).toLocaleString()}
                    </time>
                  </>
                )}
              </p>
              {attempt.text && <p className="whitespace-pre-wrap text-ink-2">{attempt.text}</p>}
              {attempt.files.map((file) => (
                <a className="text-sm underline" key={file.id} href={file.url}>
                  {file.filename}
                </a>
              ))}
              {attempt.grade ? (
                <>
                  <p className="font-medium text-ink">
                    Result {attempt.grade.total}/{attempt.grade.maximum}
                  </p>
                  <ul className="flex flex-col gap-1 text-sm text-ink-2">
                    {attempt.assignment.criteria.map((criterion, index) => {
                      const level = criterion.levels[attempt.grade!.selections[index]!]!;
                      return (
                        <li key={index}>
                          {criterion.label} · {level.label} ({level.points} points)
                        </li>
                      );
                    })}
                  </ul>
                  {attempt.grade.feedback && (
                    <p className="whitespace-pre-wrap text-ink-2">{attempt.grade.feedback}</p>
                  )}
                </>
              ) : (
                <p className="text-sm text-ink-3">Awaiting grading</p>
              )}
            </section>
          ))}
          {view.nextAttempt !== null && (
            <Form {...form}>
              <form
                onSubmit={(event) => void form.handleSubmit(submit)(event)}
                className="flex flex-col gap-4"
                noValidate
              >
                <FormField
                  control={form.control}
                  name="text"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Your answer</FormLabel>
                      <FormControl>
                        <textarea
                          rows={7}
                          className="w-full rounded-md border border-line bg-surface p-3 text-ink"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="files"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Attachments</FormLabel>
                      <FormControl>
                        <Input
                          ref={fileInput}
                          name={field.name}
                          type="file"
                          multiple
                          onBlur={field.onBlur}
                          onChange={(event) =>
                            field.onChange(Array.from(event.currentTarget.files ?? []))
                          }
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <Button
                  type="submit"
                  variant="brand"
                  className="w-full"
                  disabled={form.formState.isSubmitting}
                >
                  {form.formState.isSubmitting && <Loader2 className="animate-spin" />}
                  Submit assignment
                </Button>
              </form>
            </Form>
          )}
        </>
      )}
    </section>
  );
}
