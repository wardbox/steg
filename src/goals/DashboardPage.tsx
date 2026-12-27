import {
  useQuery,
  getGoals,
  createGoal,
  updateGoalProgress,
  deleteGoal,
  setReminder,
} from 'wasp/client/operations'
import { Plus, Minus, Check, X, Trash } from '@phosphor-icons/react'
import { Button } from '../client/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../client/components/ui/dialog'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from '../client/components/ui/form'
import { Input } from '../client/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../client/components/ui/select'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useState } from 'react'
import { formatDistanceToNow } from 'date-fns'
import { useToast } from '../hooks/use-toast'
import { cn, getErrorMessage } from '../lib/utils'
import { PageHeader } from '../root/components/page-header'
import { ProgressDots } from './components/progress-dots'
import { type GoalCategory } from '@prisma/client'
import { type GoalWithProgress } from './operations'
import {
  getPeriod,
  isForToday,
  localDay,
  needsAttention,
  storedDay,
} from './schedule'
import { motion } from 'motion/react'
import { fadeIn, staggerContainer } from '../motion/transitionPresets'

const DEFAULT_REMINDER_TIME = '19:00'

const CATEGORIES: GoalCategory[] = [
  'HEALTH',
  'FINANCE',
  'CAREER',
  'EDUCATION',
  'PERSONAL',
  'SOCIAL',
  'CREATIVE',
  'OTHER',
]

const FREQUENCY_NAMES = {
  ONE_TIME: 'One-time',
  DAILY: 'Daily',
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
  ANNUAL: 'Annual',
  CUSTOM: 'Custom',
}

const REMINDER_HINTS = {
  DAILY: 'any day you have not finished',
  WEEKLY: 'on Thursday if you are behind',
  MONTHLY: 'on the 25th if you are behind',
  ANNUAL: 'on the 1st of the month if you are behind',
  CUSTOM: 'near the end of a cycle if you are behind',
}

function getTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

function getToday() {
  return localDay(new Date(), getTimeZone())
}

/** Midnight at the start of a calendar day, in the browser's time zone. */
function startOfDay(day: string) {
  return new Date(`${day}T00:00:00`)
}

function getCurrentValue(goal: GoalWithProgress) {
  return goal.progress[0]?.value ?? null
}

function getReminderTime(goal: GoalWithProgress) {
  return goal.reminder?.enabled
    ? new Date(goal.reminder.time).toISOString().slice(11, 16)
    : null
}

const createGoalSchema = z
  .object({
    name: z.string().min(1, 'Name is required'),
    type: z.enum(['COUNTABLE', 'YES_NO']),
    category: z.enum([
      'HEALTH',
      'FINANCE',
      'CAREER',
      'EDUCATION',
      'PERSONAL',
      'SOCIAL',
      'CREATIVE',
      'OTHER',
    ]),
    frequency: z.enum([
      'ONE_TIME',
      'DAILY',
      'WEEKLY',
      'MONTHLY',
      'ANNUAL',
      'CUSTOM',
    ]),
    cycleLength: z
      .number()
      .nullable()
      .refine(
        val => {
          if (val === null) return true
          return val >= 1
        },
        {
          message: 'Cycle length must be at least 1',
        },
      ),
    cycleUnit: z.enum(['days', 'weeks', 'months']).optional(),
    startDate: z.string().min(1, 'Start date is required'),
    targetValue: z.number().nullable(),
    isReverse: z.boolean().default(false),
    endDate: z.string().optional(),
    reminderTime: z.string().nullable(),
  })
  .refine(
    data => {
      // If frequency is CUSTOM, both cycleLength and cycleUnit are required
      if (data.frequency === 'CUSTOM') {
        return data.cycleLength != null && data.cycleUnit != null
      }
      return true
    },
    {
      message: 'Cycle length and unit are required for custom frequency',
      path: ['cycleLength'], // Show error on cycleLength field
    },
  )

type CreateGoalFormData = z.infer<typeof createGoalSchema>

function NumberInput({
  value,
  onChange,
  placeholder,
  allowNull = false,
}: {
  value: number | undefined | null
  onChange: (value: number | undefined | null) => void
  placeholder?: string
  allowNull?: boolean
}) {
  return (
    <div className='flex items-center gap-2'>
      <Button
        type='button'
        variant='outline'
        size='icon'
        className='h-10 w-10'
        onClick={() => onChange(Math.max(0, (value || 0) - 1))}
      >
        <Minus className='h-3 w-3' />
      </Button>
      <div className='relative flex-1'>
        <Input
          type='number'
          placeholder={placeholder}
          value={value == null ? '' : value}
          onChange={e => {
            const val = e.target.value
            onChange(val ? parseInt(val) : allowNull ? null : undefined)
          }}
          className='text-center text-sm'
        />
      </div>
      <Button
        type='button'
        variant='outline'
        size='icon'
        className='h-10 w-10'
        onClick={() => onChange((value || 0) + 1)}
      >
        <Plus className='h-3 w-3' />
      </Button>
    </div>
  )
}

function ReminderField({
  frequency,
  value,
  onChange,
}: {
  frequency: keyof typeof REMINDER_HINTS
  value: string | null
  onChange: (value: string | null) => void
}) {
  return (
    <div className='space-y-2'>
      <div className='flex h-10 items-center justify-between gap-2'>
        <label className='flex items-center gap-2 text-sm'>
          <input
            type='checkbox'
            checked={value !== null}
            onChange={e =>
              onChange(e.target.checked ? DEFAULT_REMINDER_TIME : null)
            }
            className='h-4 w-4 border-foreground'
          />
          Email me a reminder
        </label>
        {value !== null && (
          <Input
            type='time'
            required
            aria-label='Reminder time'
            value={value}
            onChange={e => onChange(e.target.value)}
            className='w-32 text-sm'
          />
        )}
      </div>
      <p className='text-sm text-muted-foreground'>
        Sent {REMINDER_HINTS[frequency]}
      </p>
    </div>
  )
}

function UpdateGoalDialog({
  goal,
  onClose,
}: {
  goal: GoalWithProgress
  onClose: () => void
}) {
  const { toast } = useToast()
  const savedReminderTime = getReminderTime(goal)
  const form = useForm<{ value: number | null; reminderTime: string | null }>({
    defaultValues: {
      value: getCurrentValue(goal) ?? (goal.type === 'YES_NO' ? 1 : 0),
      reminderTime: savedReminderTime,
    },
  })

  const onSubmit = async ({
    value,
    reminderTime,
  }: {
    value: number | null
    reminderTime: string | null
  }) => {
    const timeZone = getTimeZone()
    try {
      // Changing only the reminder shouldn't count as a check-in.
      if (
        reminderTime === savedReminderTime ||
        form.formState.dirtyFields.value
      ) {
        await updateGoalProgress({
          goalId: goal.id,
          value: value ?? 0,
          timeZone,
        })
      }
      if (reminderTime !== savedReminderTime) {
        await setReminder({ goalId: goal.id, time: reminderTime, timeZone })
      }
      onClose()
    } catch (err) {
      toast({
        title: 'Not saved. Please try again.',
        description: getErrorMessage(err),
        variant: 'destructive',
      })
    }
  }

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className='max-h-[100dvh] max-w-sm overflow-y-auto p-6'>
        <DialogHeader>
          <DialogTitle className='text-2xl lowercase'>{goal.name}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className='space-y-6'>
            <FormField
              control={form.control}
              name='value'
              render={({ field }) => (
                <FormItem>
                  <FormControl>
                    {goal.type === 'COUNTABLE' ? (
                      <NumberInput
                        value={field.value}
                        onChange={field.onChange}
                        placeholder='Enter current value'
                        allowNull
                      />
                    ) : (
                      <div className='flex justify-center gap-4'>
                        <Button
                          type='button'
                          variant={field.value === 1 ? 'default' : 'outline'}
                          className='h-8 w-8 p-0'
                          onClick={() => field.onChange(1)}
                        >
                          <Check weight='bold' className='h-4 w-4' />
                        </Button>
                        <Button
                          type='button'
                          variant={field.value === 0 ? 'default' : 'outline'}
                          className='h-8 w-8 p-0'
                          onClick={() => field.onChange(0)}
                        >
                          <X weight='bold' className='h-4 w-4' />
                        </Button>
                      </div>
                    )}
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {goal.frequency !== 'ONE_TIME' && (
              <ReminderField
                frequency={goal.frequency}
                value={form.watch('reminderTime')}
                onChange={time =>
                  form.setValue('reminderTime', time, { shouldDirty: true })
                }
              />
            )}
            <Button
              type='submit'
              className='h-11 w-full text-base'
              disabled={form.formState.isSubmitting}
            >
              update
            </Button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}

function CreateGoalDialog() {
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const form = useForm<CreateGoalFormData>({
    resolver: zodResolver(createGoalSchema),
    defaultValues: {
      name: '',
      type: 'COUNTABLE',
      category: 'OTHER',
      frequency: 'DAILY',
      cycleLength: null,
      cycleUnit: undefined,
      startDate: getToday(),
      targetValue: null,
      endDate: undefined,
      reminderTime: DEFAULT_REMINDER_TIME,
    },
  })

  const onSubmit = async (data: CreateGoalFormData) => {
    try {
      await createGoal({
        name: data.name,
        type: data.type,
        category: data.category,
        frequency: data.frequency,
        cycleLength:
          data.frequency === 'CUSTOM' && data.cycleLength
            ? data.cycleLength
            : undefined,
        cycleUnit: data.frequency === 'CUSTOM' ? data.cycleUnit : undefined,
        startDate: new Date(data.startDate),
        targetValue: data.targetValue,
        isReverse: data.isReverse,
        endDate: data.endDate ? new Date(data.endDate) : undefined,
        reminderTime: data.frequency === 'ONE_TIME' ? null : data.reminderTime,
        timeZone: getTimeZone(),
      })
      form.reset()
      setOpen(false)
    } catch (err) {
      toast({
        title: 'Not saved. Please try again.',
        description: getErrorMessage(err),
        variant: 'destructive',
      })
    }
  }

  const frequency = form.watch('frequency')

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant='outline' className='h-11 px-4 text-base'>
          add a goal
        </Button>
      </DialogTrigger>
      <DialogContent className='max-h-[100dvh] max-w-sm overflow-y-auto p-6'>
        <DialogHeader>
          <DialogTitle className='text-2xl lowercase'>new goal</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className='space-y-6'>
            <FormField
              control={form.control}
              name='name'
              render={({ field }) => (
                <FormItem>
                  <FormLabel className='text-sm'>Name</FormLabel>
                  <FormControl>
                    <Input
                      type='text'
                      placeholder='Enter goal name'
                      autoComplete='off'
                      {...field}
                      className='text-sm'
                    />
                  </FormControl>
                  <FormDescription className='text-sm'>
                    e.g. &ldquo;Go outside for 30 min&rdquo; or &ldquo;Read 12
                    books&rdquo;
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className='grid gap-4 sm:grid-cols-2'>
              <FormField
                control={form.control}
                name='type'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className='text-sm'>Type</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      defaultValue={field.value}
                    >
                      <FormControl>
                        <SelectTrigger className='text-sm'>
                          <SelectValue>
                            {field.value === 'YES_NO' ? 'Yes/No' : 'Countable'}
                          </SelectValue>
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value='YES_NO'>
                          Yes/No
                          <span className='block text-sm text-muted-foreground'>
                            Simple completion
                          </span>
                        </SelectItem>
                        <SelectItem value='COUNTABLE'>
                          Countable
                          <span className='block text-sm text-muted-foreground'>
                            Track with numbers
                          </span>
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name='category'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className='text-sm'>Category</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      defaultValue={field.value}
                    >
                      <FormControl>
                        <SelectTrigger className='text-sm'>
                          <SelectValue placeholder='Select category' />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value='HEALTH'>Health</SelectItem>
                        <SelectItem value='FINANCE'>Finance</SelectItem>
                        <SelectItem value='CAREER'>Career</SelectItem>
                        <SelectItem value='EDUCATION'>Education</SelectItem>
                        <SelectItem value='PERSONAL'>Personal</SelectItem>
                        <SelectItem value='SOCIAL'>Social</SelectItem>
                        <SelectItem value='CREATIVE'>Creative</SelectItem>
                        <SelectItem value='OTHER'>Other</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name='frequency'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className='text-sm'>Frequency</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      defaultValue={field.value}
                    >
                      <FormControl>
                        <SelectTrigger className='text-sm'>
                          <SelectValue>
                            {FREQUENCY_NAMES[field.value]}
                          </SelectValue>
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value='ONE_TIME'>
                          One-time
                          <span className='block text-sm text-muted-foreground'>
                            Single achievement
                          </span>
                        </SelectItem>
                        <SelectItem value='DAILY'>
                          Daily
                          <span className='block text-sm text-muted-foreground'>
                            Repeat every day
                          </span>
                        </SelectItem>
                        <SelectItem value='WEEKLY'>Weekly</SelectItem>
                        <SelectItem value='MONTHLY'>Monthly</SelectItem>
                        <SelectItem value='ANNUAL'>Annual</SelectItem>
                        <SelectItem value='CUSTOM'>
                          Custom
                          <span className='block text-sm text-muted-foreground'>
                            Set your own cycle
                          </span>
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            {frequency === 'CUSTOM' && (
              <>
                <div className='grid gap-4 sm:grid-cols-2'>
                  <FormField
                    control={form.control}
                    name='cycleLength'
                    render={({ field: { value, onChange } }) => (
                      <FormItem>
                        <FormLabel className='text-sm'>Cycle Length</FormLabel>
                        <FormControl>
                          <NumberInput
                            value={value}
                            onChange={onChange}
                            placeholder='Enter cycle length'
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name='cycleUnit'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className='text-sm'>Cycle Unit</FormLabel>
                        <Select
                          onValueChange={field.onChange}
                          defaultValue={field.value || undefined}
                        >
                          <FormControl>
                            <SelectTrigger className='text-sm'>
                              <SelectValue placeholder='Select unit' />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value='days'>Days</SelectItem>
                            <SelectItem value='weeks'>Weeks</SelectItem>
                            <SelectItem value='months'>Months</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <FormField
                  control={form.control}
                  name='startDate'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className='text-sm'>Start Date</FormLabel>
                      <FormControl>
                        <Input
                          type='date'
                          autoComplete='off'
                          {...field}
                          className='text-sm'
                        />
                      </FormControl>
                      <FormDescription className='text-sm'>
                        When should the cycles start?
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </>
            )}
            {form.watch('type') === 'COUNTABLE' && (
              <>
                <FormField
                  control={form.control}
                  name='targetValue'
                  render={({ field: { value, onChange } }) => (
                    <FormItem>
                      <FormLabel className='text-sm'>Target Value</FormLabel>
                      <FormControl>
                        <NumberInput
                          value={value}
                          onChange={onChange}
                          placeholder='Enter target value'
                          allowNull
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name='isReverse'
                  render={({ field }) => (
                    <FormItem>
                      <div className='flex items-center gap-2'>
                        <FormControl>
                          <input
                            type='checkbox'
                            checked={field.value}
                            onChange={field.onChange}
                            className='h-4 w-4 border-foreground'
                          />
                        </FormControl>
                        <FormLabel className='text-sm'>
                          Reverse goal (lower numbers are better)
                        </FormLabel>
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </>
            )}
            <FormField
              control={form.control}
              name='endDate'
              render={({ field }) => (
                <FormItem>
                  <FormLabel className='text-sm'>End Date (Optional)</FormLabel>
                  <FormControl>
                    <Input
                      type='date'
                      autoComplete='off'
                      {...field}
                      className='text-sm'
                    />
                  </FormControl>
                  <FormDescription className='text-sm'>
                    Leave empty for ongoing goals/habits
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            {frequency !== 'ONE_TIME' && (
              <ReminderField
                frequency={frequency}
                value={form.watch('reminderTime')}
                onChange={time => form.setValue('reminderTime', time)}
              />
            )}
            <Button
              type='submit'
              className='h-11 w-full text-base'
              disabled={form.formState.isSubmitting}
            >
              create
            </Button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}

function DeleteConfirmDialog({
  goal,
  onClose,
}: {
  goal: GoalWithProgress
  onClose: () => void
}) {
  const { toast } = useToast()
  const handleDelete = async () => {
    try {
      await deleteGoal({ id: goal.id })
      onClose()
    } catch (err) {
      toast({
        title: 'Not deleted. Please try again.',
        description: getErrorMessage(err),
        variant: 'destructive',
      })
    }
  }

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className='max-h-[100dvh] max-w-sm overflow-y-auto p-6'>
        <DialogHeader>
          <DialogTitle className='text-2xl lowercase'>delete goal</DialogTitle>
        </DialogHeader>
        <div className='space-y-4 pt-4'>
          <p className='text-sm'>
            Are you sure you want to delete &ldquo;{goal.name}&rdquo;?
          </p>
          <div className='flex justify-end gap-2'>
            <Button
              type='button'
              variant='outline'
              className='border-foreground px-3 text-sm'
              onClick={onClose}
            >
              cancel
            </Button>
            <Button
              type='button'
              variant='outline'
              className='border-destructive px-3 text-sm text-destructive hover:bg-destructive hover:text-destructive-foreground'
              onClick={handleDelete}
            >
              delete
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function describePeriod(goal: GoalWithProgress, today: string) {
  const period = getPeriod(goal, today)
  const isUpcoming =
    goal.frequency === 'CUSTOM' && storedDay(goal.startDate) > today
  const name =
    goal.frequency === 'CUSTOM' && period
      ? `cycle ${period.index + 1}`
      : goal.frequency.toLowerCase().replace('_', ' ')
  if (!period) return name

  const change = formatDistanceToNow(
    startOfDay(isUpcoming ? period.start : period.end),
    { addSuffix: true },
  )
  return `${name}, ${isUpcoming ? 'starts' : 'resets'} ${change}`
}

function Filters({
  categories,
  selected,
  onChange,
}: {
  categories: GoalCategory[]
  selected: Set<GoalCategory>
  onChange: (selected: Set<GoalCategory>) => void
}) {
  return (
    <div
      className='flex flex-wrap gap-x-4'
      role='group'
      aria-label='Filter by category'
    >
      {categories.map(category => {
        const isSelected = selected.has(category)
        return (
          <button
            key={category}
            type='button'
            aria-pressed={isSelected}
            onClick={() => {
              const next = new Set(selected)
              if (!next.delete(category)) next.add(category)
              onChange(next)
            }}
            className={cn(
              'h-11 underline-offset-[5px] hover:underline',
              isSelected && 'font-bold underline decoration-2',
            )}
          >
            {category.toLowerCase()}
          </button>
        )
      })}
    </div>
  )
}

function isDone(goal: GoalWithProgress) {
  const value = getCurrentValue(goal)
  if (value === null) return false
  if (goal.type === 'YES_NO') return value > 0
  if (!goal.targetValue) return true
  return goal.isReverse ? value <= goal.targetValue : value >= goal.targetValue
}

function GoalRow({
  goal,
  today,
  onUpdate,
  onDelete,
}: {
  goal: GoalWithProgress
  today: string
  onUpdate: () => void
  onDelete: () => void
}) {
  const value = getCurrentValue(goal)
  const done = isDone(goal)
  const isDue = needsAttention(goal, value, today)

  return (
    <motion.li
      variants={fadeIn}
      className='flex items-center justify-between gap-x-4 border-t py-4'
    >
      <div className='min-w-0 space-y-1'>
        <h3 className='break-words text-lg lowercase leading-snug sm:text-xl'>
          {goal.name}
        </h3>
        <div className='flex flex-wrap items-center gap-x-2.5 gap-y-1 font-medium'>
          {goal.type === 'COUNTABLE' ? (
            <>
              {!!goal.targetValue && !goal.isReverse && (
                <ProgressDots value={value ?? 0} target={goal.targetValue} />
              )}
              <span className='tabular-nums'>
                {value ?? 0}
                {goal.targetValue ? ` / ${goal.targetValue}` : ''}
              </span>
              {goal.isReverse && !!goal.targetValue && <span>or fewer</span>}
              {!!goal.targetValue && !goal.isReverse && done && (
                <span>done</span>
              )}
            </>
          ) : (
            <span>{done ? 'done' : 'not yet'}</span>
          )}
        </div>
        <p className='text-sm text-muted-foreground'>
          {describePeriod(goal, today)}
        </p>
      </div>
      <div className='flex shrink-0 items-center'>
        <Button
          variant={isDue ? 'default' : 'outline'}
          className='h-11 px-4 text-base'
          onClick={onUpdate}
        >
          {isDue ? 'check in' : 'update'}
        </Button>
        <Button
          variant='ghost'
          size='icon'
          aria-label={`Delete ${goal.name}`}
          className='-mr-3 h-11 w-11 text-muted-foreground hover:bg-destructive hover:text-destructive-foreground sm:mr-0'
          onClick={onDelete}
        >
          <Trash className='h-4 w-4' />
        </Button>
      </div>
    </motion.li>
  )
}

export function DashboardPage() {
  const {
    data: goals = [],
    isLoading,
    error,
  } = useQuery(
    getGoals,
    { timeZone: getTimeZone() },
    // Keep a page left open overnight on the right day.
    { refetchOnWindowFocus: true, refetchInterval: 5 * 60 * 1000 },
  )
  const today = getToday()
  const [selectedGoal, setSelectedGoal] = useState<GoalWithProgress | null>(
    null,
  )
  const [goalToDelete, setGoalToDelete] = useState<GoalWithProgress | null>(
    null,
  )
  const [selected, setSelected] = useState<Set<GoalCategory>>(new Set())

  const categories = CATEGORIES.filter(category =>
    goals.some(goal => goal.category === category),
  )
  // Ignore a selected category once its last goal is gone.
  const active = categories.filter(category => selected.has(category))
  const visible = goals.filter(
    goal => active.length === 0 || active.includes(goal.category),
  )
  const isToday = (goal: GoalWithProgress) =>
    isForToday(goal, getCurrentValue(goal), today)
  const lists = [
    { title: 'today', goals: visible.filter(isToday) },
    { title: 'later', goals: visible.filter(goal => !isToday(goal)) },
  ].filter(list => list.goals.length > 0)

  if (isLoading) return null

  return (
    <>
      <PageHeader title='goals' />
      <div className='mx-auto max-w-3xl px-4 pb-16 pt-4 sm:px-6 sm:pt-6'>
        {categories.length > 1 && (
          <Filters
            categories={categories}
            selected={new Set(active)}
            onChange={setSelected}
          />
        )}

        <div className='relative mt-2'>
          <div className='absolute right-0 top-0'>
            <CreateGoalDialog />
          </div>

          {error ? (
            <p role='alert' className='min-h-14 pr-36 pt-2'>
              Your goals didn&apos;t load. Refresh to try again.
            </p>
          ) : (
            goals.length === 0 && (
              <div className='min-h-14 pr-36 pt-1.5'>
                <h2 className='text-2xl'>no goals yet</h2>
                <p className='mt-1'>
                  Add one and check in whenever you make progress.
                </p>
              </div>
            )
          )}

          <motion.div
            className='space-y-10'
            variants={staggerContainer}
            initial='hidden'
            animate='show'
            exit='exit'
          >
            {lists.map(({ title, goals }) => (
              <section key={title}>
                <h2 className='flex h-14 items-start pt-1.5 text-2xl'>
                  {title}
                </h2>
                <ul className='border-b'>
                  {goals.map(goal => (
                    <GoalRow
                      key={goal.id}
                      goal={goal}
                      today={today}
                      onUpdate={() => setSelectedGoal(goal)}
                      onDelete={() => setGoalToDelete(goal)}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </motion.div>
        </div>
      </div>

      {selectedGoal && (
        <UpdateGoalDialog
          goal={selectedGoal}
          onClose={() => setSelectedGoal(null)}
        />
      )}

      {goalToDelete && (
        <DeleteConfirmDialog
          goal={goalToDelete}
          onClose={() => setGoalToDelete(null)}
        />
      )}
    </>
  )
}
