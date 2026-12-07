<script lang="ts" module>
  export interface RecurrenceValue {
    /** ISO-8601 duration, e.g. `P1M`, `P3M`, `P14D`. */
    recurrence: string;
    /** First-due date as `YYYY-MM-DD`; day-of-month is 1-28. */
    anchorDate: string;
  }

  export interface RecurrencePickerProps {
    /** ISO-8601 duration. Bindable. Defaults to monthly (`P1M`). */
    recurrence?: string;
    /** `YYYY-MM-DD` first-due date. Bindable. Defaults to the next 1st. */
    anchorDate?: string;
    /** Form field name for the hidden recurrence input. */
    recurrenceName?: string;
    /** Form field name for the hidden anchor date input. */
    anchorDateName?: string;
    disabled?: boolean;
    class?: ClassValue;
    onchange?: (value: RecurrenceValue) => void;
  }
</script>

<script lang="ts">
  import type { ClassValue } from 'svelte/elements';
  import FormLabel from '$components/formLabel/formLabel.svelte';
  import { ordinalSuffix } from '$utils/numbers';
  import {
    DEFAULT_RECURRENCE,
    MAX_ANCHOR_DAY,
    RECURRENCE_PRESETS,
    nextOccurrenceOnOrAfter,
    parseAnchorDate,
  } from '$lib/util/recurrence';
  import {
    CUSTOM_UNITS,
    anchorDay,
    localToday,
    nextAnchorForDay,
    recurrenceForSelection,
    selectionFromRecurrence,
    usesDayOfMonth,
    type CustomUnit,
    type PickerMode,
  } from './pickerState';

  let {
    recurrence = $bindable(DEFAULT_RECURRENCE),
    anchorDate = $bindable(nextAnchorForDay(1)),
    recurrenceName = 'recurrence',
    anchorDateName = 'anchorDate',
    disabled = false,
    class: className,
    onchange,
  }: RecurrencePickerProps = $props();

  // Seed the controls from the incoming value once; after that the controls
  // drive `recurrence` (so typing "1" into a custom month count doesn't snap
  // the UI over to the Monthly preset).
  // svelte-ignore state_referenced_locally
  const initial = selectionFromRecurrence(recurrence);
  // svelte-ignore state_referenced_locally
  const initialAnchor = anchorDate;
  let mode: PickerMode = $state(initial.mode);
  let customCount: number = $state(initial.count);
  let customUnit: CustomUnit = $state(initial.unit);

  // Normalize whatever came in (e.g. `P2W`) to the value the controls show.
  // svelte-ignore state_referenced_locally
  recurrence = recurrenceForSelection(initial) ?? DEFAULT_RECURRENCE;

  const dayOfMonth = $derived(anchorDay(anchorDate));
  const anchorError = $derived.by(() => {
    if (!anchorDate) return 'Pick a first due date';
    try {
      parseAnchorDate(anchorDate);
      return '';
    } catch {
      return `Pick a date on day 1–${MAX_ANCHOR_DAY} of the month`;
    }
  });

  const nextDue = $derived.by(() => {
    if (anchorError) return null;
    try {
      return nextOccurrenceOnOrAfter(
        parseAnchorDate(anchorDate),
        recurrence,
        localToday(),
      );
    } catch {
      return null;
    }
  });

  const nextDueLabel = $derived(
    nextDue?.toLocaleDateString(undefined, {
      timeZone: 'UTC',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }),
  );

  function emit() {
    onchange?.({ recurrence, anchorDate });
  }

  function changeMode() {
    // Opening Custom starts from the current cadence (Quarterly -> every 3
    // months) instead of whatever the custom fields last held.
    if (mode === 'custom') {
      const current = selectionFromRecurrence(recurrence);
      customCount = current.count;
      customUnit = current.unit;
    }
    updateRecurrence();
  }

  function updateRecurrence() {
    const next = recurrenceForSelection({
      mode,
      count: customCount,
      unit: customUnit,
    });
    // An invalid custom count leaves the last valid value in place; the
    // number input's own min/step validation blocks the form submit.
    if (next) {
      recurrence = next;
      // The day-of-month select can't show an invalid anchor, so reset it to
      // the next 1st when switching to Monthly with one.
      if (usesDayOfMonth(next) && mode !== 'custom' && anchorError) {
        anchorDate = nextAnchorForDay(1);
      }
      emit();
    }
  }

  function setDayOfMonth(day: number) {
    // Re-selecting the day the bill already had keeps its original anchor, so
    // an untouched edit form doesn't register as a schedule change.
    anchorDate =
      anchorDay(initialAnchor) === day ? initialAnchor : nextAnchorForDay(day);
    emit();
  }

  function validity(node: HTMLInputElement, message: string) {
    node.setCustomValidity(message);
    return {
      update(next: string) {
        node.setCustomValidity(next);
      },
    };
  }
</script>

<div class={['flex flex-wrap gap-3', className]}>
  <div class="flex flex-col gap-2 flex-1 min-w-40">
    <FormLabel label="Repeats">
      <select class="select" bind:value={mode} onchange={changeMode} {disabled}>
        {#each RECURRENCE_PRESETS as preset (preset.id)}
          <option value={preset.id}>{preset.label}</option>
        {/each}
        <option value="custom">Custom…</option>
      </select>
    </FormLabel>
    {#if mode === 'custom'}
      <div class="flex items-center gap-2" role="group" aria-label="Custom">
        <span>Every</span>
        <input
          class="input w-20"
          type="number"
          min="1"
          step="1"
          required
          aria-label="Repeat every N"
          bind:value={customCount}
          oninput={updateRecurrence}
          {disabled}
        />
        <select
          class="select"
          aria-label="Unit"
          bind:value={customUnit}
          onchange={updateRecurrence}
          {disabled}
        >
          {#each CUSTOM_UNITS as unit (unit.value)}
            <option value={unit.value}>{unit.label}</option>
          {/each}
        </select>
      </div>
    {/if}
  </div>

  <div class="flex-1 min-w-40">
    {#if usesDayOfMonth(recurrence) && mode !== 'custom'}
      <FormLabel
        label="Due day"
        description={nextDueLabel ? `Next due ${nextDueLabel}` : undefined}
      >
        <select
          class="select"
          value={dayOfMonth ?? 1}
          onchange={(e) => setDayOfMonth(Number(e.currentTarget.value))}
          {disabled}
        >
          {#each Array.from({ length: MAX_ANCHOR_DAY }, (_, i) => i + 1) as day (day)}
            <option value={day}>{day}{ordinalSuffix(day)}</option>
          {/each}
        </select>
      </FormLabel>
    {:else}
      <FormLabel
        label="First due date"
        description={nextDueLabel ? `Next due ${nextDueLabel}` : undefined}
      >
        <input
          class="input"
          type="date"
          required
          bind:value={anchorDate}
          oninput={emit}
          use:validity={anchorError}
          aria-invalid={anchorDate && anchorError ? 'true' : undefined}
          {disabled}
        />
      </FormLabel>
      <!-- FormLabel's own error slot is shown via a scoped
           `label:has(:invalid)` rule that can't see inputs rendered by other
           components, so the message is rendered here instead. -->
      {#if anchorDate && anchorError}
        <p class="text-sm text-error-500 mt-1" role="alert">{anchorError}</p>
      {/if}
    {/if}
  </div>

  <input type="hidden" name={recurrenceName} value={recurrence} />
  <input type="hidden" name={anchorDateName} value={anchorDate} />
</div>
