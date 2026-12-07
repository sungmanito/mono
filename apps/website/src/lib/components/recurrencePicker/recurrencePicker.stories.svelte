<script lang="ts" module>
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import RecurrencePicker from './recurrencePicker.svelte';
  const { Story } = defineMeta({
    title: 'RecurrencePicker',
    component: RecurrencePicker,
    tags: ['autodocs'],
  });
</script>

<Story name="Default (monthly)" />
<Story
  name="Monthly on the 16th"
  args={{ recurrence: 'P1M', anchorDate: '2026-11-16' }}
/>
<Story
  name="Quarterly"
  args={{ recurrence: 'P3M', anchorDate: '2026-11-16' }}
/>
<Story name="Annual" args={{ recurrence: 'P1Y', anchorDate: '2027-03-01' }} />
<Story
  name="Biweekly"
  args={{ recurrence: 'P14D', anchorDate: '2026-12-04' }}
/>
<Story
  name="Custom (every 3 weeks)"
  args={{ recurrence: 'P21D', anchorDate: '2026-12-01' }}
/>
<Story
  name="Invalid anchor day"
  args={{ recurrence: 'P3M', anchorDate: '2026-11-30' }}
/>
<Story name="Disabled" args={{ disabled: true, recurrence: 'P6M' }} />
