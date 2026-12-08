<script lang="ts">
  import { pushState } from '$app/navigation';
  import Drawerify from '$components/drawerify/drawerify.svelte';
  import Button from '$lib/components/button/button.svelte';
  import Pill from '$lib/components/pill/pill.svelte';
  import ButtonGroup from '$lib/components/buttonGroup/buttonGroup.svelte';
  import { makeShowDrawerUtil } from '$utils/drawer.svelte';
  import {
    CheckIcon,
    ClockAlertIcon,
    TriangleAlertIcon,
    WatchIcon,
  } from 'lucide-svelte';
  import type { Component } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import BillDetailsComponent from './bills/[id=ulid]/+page.svelte';
  import CreateBillComponent from './bills/create/+page.svelte';
  import CreatePaymentComponent from './payments/create/[id=ulid]/+page.svelte';
  import CreatePaymentsComponent from './payments/create/+page.svelte';
  import { hijack } from '$lib/attachments/hijack.svelte';
  import { getUserHouseholdBills } from '$lib/remotes/dashboard.remote';
  import { createQuery } from '@tanstack/svelte-query';

  let createBillDrawer = makeShowDrawerUtil('/dashboard/bills/create');
  let createBillDetailsDrawer = makeShowDrawerUtil('/dashboard/bills/');
  let makeOrUpdatePayment = makeShowDrawerUtil('/dashbaord/payments/create');
  let makeMultiplePayments = makeShowDrawerUtil('/dashboard/payments/create');

  /** @description Hijacks nav on Anchor Elements, opening up the details modal */
  const hijackNav: Attachment<HTMLAnchorElement> = (el) => {
    function listener(e: MouseEvent) {
      e.preventDefault();
      createBillDetailsDrawer.url = el.href;
      createBillDetailsDrawer.show = true;
    }
    el.addEventListener('click', listener, false);

    return () => {
      el.removeEventListener('click', listener, false);
    };
  };

  type Filters = 'all' | 'overdue' | 'upcoming' | 'paid';

  // We make the function that does this callable outside of the queryFn so that
  // we can use svelte's async setup to fetch the data in `initialData` before
  // client hydration.
  async function billsByStatusQueryFn() {
    const bills = await getUserHouseholdBills();
    const byStatus = bills.reduce(
      (all, cur) => {
        all.all.push(cur);
        all[cur.status].push(cur);
        return all;
      },
      {
        all: [],
        overdue: [],
        upcoming: [],
        paid: [],
      } as Record<Filters, typeof bills>,
    );
    return byStatus;
  }

  const initialData = await billsByStatusQueryFn();

  let billsByStatus = createQuery(() => ({
    queryKey: ['dashboard', 'homepage', 'bills-by-status'],
    queryFn: billsByStatusQueryFn,
    staleTime: 5 * 60 * 1_000,
    suspense: true,
    initialData,
  }));

  let filter: Filters = $state('all');

  $inspect(billsByStatus);
</script>

<svelte:head>
  <title>Dashboard &ndash; Home</title>
</svelte:head>

<Drawerify
  bind:open={makeMultiplePayments.show}
  component={CreatePaymentsComponent}
  url={makeMultiplePayments.url}
/>

<Drawerify
  bind:open={makeOrUpdatePayment.show}
  url={makeOrUpdatePayment.url}
  component={CreatePaymentComponent as Component<{
    data: unknown;
    component: boolean;
    onclose: () => void;
  }>}
  onopen={() => {
    pushState(makeOrUpdatePayment.url, {});
  }}
  onclose={async () => {
    history.go(-1);
    // Bust the remote query cache before svelte-query re-runs its queryFn,
    // otherwise the refetch just re-reads the stale cached result.
    await getUserHouseholdBills().refresh();
    billsByStatus.refetch();
  }}
  id={makeOrUpdatePayment.url.split('/').at(-1)}
/>

<Drawerify
  bind:open={createBillDrawer.show}
  url={createBillDrawer.url}
  component={CreateBillComponent as Component<{
    data: unknown;
    component: boolean;
    onclose: () => void;
  }>}
/>

<Drawerify
  bind:open={createBillDetailsDrawer.show}
  url={createBillDetailsDrawer.url}
  component={BillDetailsComponent as Component<{
    data: unknown;
    component: boolean;
    onclose: () => void;
  }>}
  id={createBillDetailsDrawer.url.split('/').at(-1)}
/>

<svelte:boundary>
  {#snippet pending()}
    <div class="min-h-screen container mx-auto mt-6">
      <div
        class="h-20 rounded-2xl animate-pulse bg-surface-100-800-token mb-6"
      ></div>
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
        {#each Array(3) as _}
          <div
            class="rounded-xl bg-surface-100-800-token h-28 animate-pulse"
          ></div>
        {/each}
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div class="lg:col-span-2 rounded-2xl bg-surface-800 p-6 shadow mb-6">
          {#each Array(5) as _}
            <div
              class="h-16 rounded-xl bg-surface-300 animate-pulse mb-4"
            ></div>
          {/each}
        </div>
        <div class="rounded-2xl bg-surface-800 p-6 h-48 animate-pulse"></div>
      </div>
    </div>
  {/snippet}

  {@const summary = [
    {
      label: 'Paid This Month',
      value: billsByStatus.data.paid.length,
      icon: CheckIcon,
      iconBg: 'bg-green-500',
      iconText: 'text-green-700',
    },
    {
      label: 'Overdue',
      value: billsByStatus.data.overdue.length,
      icon: TriangleAlertIcon,
      iconBg: 'bg-red-500',
      iconText: 'text-red-700',
    },
    {
      label: 'Due This Week',
      value: billsByStatus.data.upcoming.length,
      icon: WatchIcon,
      iconBg: 'bg-blue-500',
      iconText: 'text-blue-500',
    },
  ]}

  <div class="min-h-screen container mx-auto mt-6">
    <!-- Header -->
    <div
      class="flex items-center justify-between rounded-2xl bg-surface-100-800-token p-6 mb-6 shadow"
    >
      <h1 class="flex items-center gap-3">
        <div class="text-3xl">🧾</div>
        <div class="text-3xl font-bold text-on-surface-token">Dashboard</div>
      </h1>
      <div class="text-right">
        <div class="text-surface-700-200-token text-sm">Total Outstanding</div>
        <div class="text-3xl font-bold text-warning-300-600-token">
          {(0).toLocaleString(undefined, {
            style: 'currency',
            currency: 'USD',
          })}
        </div>
      </div>
    </div>

    <!-- Summary Cards -->
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
      {#each summary as s}
        <div
          class="rounded-xl bg-surface-100-800-token p-5 flex flex-col gap-2 shadow transition-transform duration-200 hover:-translate-y-2"
        >
          <h3 class="flex items-center justify-between">
            <span class="text-surface-800-100-token">{s.label}</span>
            <div
              class={`rounded-lg text-center inline-block w-[45px] h-[45px] p-2 ${s.iconBg} bg-opacity-20`}
            >
              <s.icon class={`h-8 ${s.iconText}`} />
            </div>
          </h3>
          <div class="text-3xl font-bold text-primary-600-300-token">
            {s.value}
          </div>
        </div>
      {/each}
    </div>

    <!-- Main Content -->
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <!-- Recent Bills -->
      <div class="lg:col-span-2">
        <div class="rounded-2xl bg-surface-800 p-6 shadow mb-6">
          <div class="flex items-center justify-between mb-4">
            <h2 class="text-2xl font-bold text-surface-800-100">
              Recent Bills
            </h2>
            <div class="flex gap-3">
              {#if billsByStatus.isStale}
                <Button
                  class="btn-sm bg-gradient-to-r variant-gradient-tertiary-secondary rounded-lg"
                  onclick={() => billsByStatus.refetch()}
                >
                  Refresh
                </Button>
              {/if}

              <ButtonGroup options={[]} />

              <div class="btn-group variant-filled">
                <button
                  class={[
                    {
                      'bg-purple-500 text-white font-semibold':
                        filter === 'all',
                      'px-3 py-1 text-purple-300 hover:bg-purple-100':
                        filter !== 'all',
                    },
                  ]}
                  onclick={() => (filter = 'all')}
                >
                  All
                </button>
                <button
                  onclick={() => (filter = 'overdue')}
                  class={[
                    {
                      'bg-purple-500 text-white font-semibold':
                        filter === 'overdue',
                      'px-3 py-1 text-purple-300 hover:bg-purple-100':
                        filter !== 'overdue',
                    },
                  ]}
                >
                  Overdue
                </button>
                <button
                  onclick={() => (filter = 'upcoming')}
                  class={[
                    {
                      'bg-purple-500 text-white font-semibold':
                        filter === 'upcoming',
                      'px-3 py-1 text-purple-300 hover:bg-purple-100':
                        filter !== 'upcoming',
                    },
                  ]}
                >
                  Pending
                </button>
                <button
                  class={[
                    {
                      'bg-purple-500 text-white font-semibold':
                        filter === 'paid',
                      'px-3 py-1 text-purple-300 hover:bg-purple-100':
                        filter !== 'paid',
                    },
                  ]}
                  onclick={() => (filter = 'paid')}
                >
                  Paid
                </button>
              </div>
            </div>
          </div>
          <div class="flex flex-col gap-4" role="list">
            {#each billsByStatus.data?.[filter] as bill}
              <div
                class="flex items-center justify-between rounded-xl bg-surface-300 p-4 shadow border border-gray-100 transition-transform hover:translate-x-2"
                role="listitem"
              >
                <div class="flex items-center gap-3">
                  <div>
                    <div class="font-semibold text-gray-800 text-lg">
                      {bill.billName}
                    </div>
                    <div class="text-gray-700 text-sm">
                      Due: {bill.occurrenceDate.getUTCDate()}
                    </div>
                    <div class="text-gray-700 text-sm">
                      {bill.householdName}
                    </div>
                  </div>
                </div>
                <div class="flex flex-col items-end">
                  <div class="font-bold text-lg text-gray-800">
                    ${bill.amount.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                  <div class="flex items-center gap-3">
                    <Pill color={bill.status} display="inline" class="mt-1" />
                    <a
                      href={`/dashboard/bills/${bill.id}`}
                      class="btn-sm variant-filled-secondary rounded-lg"
                      {@attach hijackNav}
                    >
                      Details
                    </a>
                    {#if bill.payment?.id}
                      <a
                        class="btn-sm rounded-full bg-gradient-to-br variant-gradient-primary-tertiary"
                        {@attach hijack({
                          onclick: (e) => {
                            const target = e.currentTarget as HTMLAnchorElement;
                            makeOrUpdatePayment.url = target.href;
                            makeOrUpdatePayment.show = true;
                          },
                        })}
                        href={`/dashboard/payments/create/${bill.payment.id}`}
                      >
                        {#if bill.payment.paidAt !== null}
                          Update
                        {:else}
                          Pay
                        {/if}
                      </a>
                    {/if}
                  </div>
                </div>
              </div>
            {:else}
              <p>There are no bills that match this filter</p>
            {/each}
          </div>
        </div>
      </div>
      <!-- Quick Actions -->
      <div>
        <div class="rounded-2xl bg-surface-800 p-6 shadow mb-6">
          <h2 class="text-xl font-bold text-surface-800-100-token mb-4">
            Quick Actions
          </h2>
          <Button
            class="w-full mb-3 py-2 rounded-xl bg-gradient-to-r from-purple-500 to-purple-400 text-white font-semibold text-lg flex items-center justify-center gap-2"
            variant="custom"
            onclick={() => {
              createBillDrawer.show = true;
            }}
          >
            ➕ Add New Bill
          </Button>
          <div class="flex gap-3">
            <button
              class="w-full mb-3 py-2 rounded-xl bg-yellow-100 text-yellow-800 font-semibold flex items-center gap-2 justify-center"
              onclick={() => {
                const ids = billsByStatus.data.upcoming
                  .filter((bill) => bill.payment !== null)
                  .map((b) => `payments[]=${b.payment?.id}`)
                  .join('&');
                makeMultiplePayments.url = `/dashboard/payments/create?${ids}`;
                makeMultiplePayments.show = true;
              }}
            >
              📁 Pay This Week
            </button>
            <button
              class="w-full mb-3 py-2 rounded-xl bg-red-100 text-red-700 font-semibold flex items-center gap-2 justify-center"
              onclick={() => {
                const ids = billsByStatus.data.overdue
                  .map((bill) => `payments[]=${bill.payment?.id}`)
                  .join('&');
                makeMultiplePayments.url = `/dashboard/payments/create?${ids}`;
                makeMultiplePayments.show = true;
              }}
            >
              <ClockAlertIcon size="1em" />
              Pay Overdue
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</svelte:boundary>
