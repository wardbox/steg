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
import { CATEGORIES, LineBullet, LINES, Stops } from './components/line-bullet'
import { type GoalCategory } from '@prisma/client'
import { type GoalWithProgress } from './operations'
import { getPeriod, localDay, needsAttention, storedDay } from './schedule'
import { motion } from 'motion/react'
import { fadeIn, staggerContainer } from '../motion/transitionPresets'

const DEFAULT_REMINDER_TIME = '19:00'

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
        className='h-10 w-10 rounded-none'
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
          className='rounded-none text-center text-sm'
        />
      </div>
      <Button
        type='button'
        variant='outline'
        size='icon'
        className='h-10 w-10 rounded-none'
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
            className='h-4 w-4 rounded-none border-foreground'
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
            className='w-32 rounded-none text-sm'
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
      <DialogContent className='max-h-[100dvh] max-w-sm overflow-y-auto rounded-none border-2 border-foreground p-6 sm:rounded-none'>
        <DialogHeader>
          <DialogTitle className='text-2xl font-semibold lowercase tracking-tight'>
            {goal.name}
          </DialogTitle>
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
                          className='h-8 w-8 rounded-none p-0'
                          onClick={() => field.onChange(1)}
                        >
                          <Check weight='bold' className='h-4 w-4' />
                        </Button>
                        <Button
                          type='button'
                          variant={field.value === 0 ? 'default' : 'outline'}
                          className='h-8 w-8 rounded-none p-0'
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
              className='h-11 w-full rounded-none text-base'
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
        <Button className='h-11 rounded-none px-5 text-base'>
          <Plus weight='bold' />
          add
        </Button>
      </DialogTrigger>
      <DialogContent className='max-h-[100dvh] max-w-sm overflow-y-auto rounded-none border-2 border-foreground p-6 sm:rounded-none'>
        <DialogHeader>
          <DialogTitle className='text-2xl font-semibold lowercase tracking-tight'>
            new goal
          </DialogTitle>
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
                      className='rounded-none text-sm'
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
                        <SelectTrigger className='rounded-none text-sm'>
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
                        <SelectTrigger className='rounded-none text-sm'>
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
                        <SelectTrigger className='rounded-none text-sm'>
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
                            <SelectTrigger className='rounded-none text-sm'>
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
                          className='rounded-none text-sm'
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
                            className='h-4 w-4 rounded-none border-foreground'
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
                      className='rounded-none text-sm'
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
              className='h-11 w-full rounded-none text-base'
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
      <DialogContent className='max-h-[100dvh] max-w-sm overflow-y-auto rounded-none border-2 border-foreground p-6 sm:rounded-none'>
        <DialogHeader>
          <DialogTitle className='text-2xl font-semibold lowercase tracking-tight'>
            delete goal
          </DialogTitle>
        </DialogHeader>
        <div className='space-y-4 pt-4'>
          <p className='text-sm'>
            Are you sure you want to delete &ldquo;{goal.name}&rdquo;?
          </p>
          <div className='flex justify-end gap-2'>
            <Button
              type='button'
              variant='outline'
              className='rounded-none border-foreground px-3 text-sm'
              onClick={onClose}
            >
              cancel
            </Button>
            <Button
              type='button'
              variant='outline'
              className='rounded-none border-destructive px-3 text-sm text-destructive hover:bg-destructive hover:text-destructive-foreground'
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

function PeriodInfo({
  goal,
  today,
}: {
  goal: GoalWithProgress
  today: string
}) {
  const period = getPeriod(goal, today)
  const isUpcoming =
    goal.frequency === 'CUSTOM' && storedDay(goal.startDate) > today

  return (
    <>
      <span>
        {goal.frequency === 'CUSTOM' && period
          ? `Cycle ${period.index + 1}`
          : goal.frequency.toLowerCase().replace('_', ' ')}
      </span>
      {period && (
        <>
          <span>•</span>
          <span>
            {isUpcoming ? 'Starts ' : 'Resets '}
            {formatDistanceToNow(
              startOfDay(isUpcoming ? period.start : period.end),
              { addSuffix: true },
            )}
          </span>
        </>
      )}
    </>
  )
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
      className='flex flex-wrap gap-2'
      role='group'
      aria-label='Filter lines'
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
              'flex h-11 items-center gap-2 pr-3 text-sm transition-opacity',
              selected.size > 0 && !isSelected && 'opacity-40 hover:opacity-80',
            )}
          >
            <LineBullet category={category} className='h-7 w-7 text-sm' />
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

function GoalStop({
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

  return (
    <motion.li
      variants={fadeIn}
      className='relative flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4 pl-14'
    >
      <span
        aria-hidden
        className={cn(
          'circle absolute left-2 top-5 z-10 h-6 w-6 border-4 border-foreground',
          done ? 'bg-foreground' : 'bg-background',
        )}
      />
      <div className='min-w-0 flex-1 basis-60 space-y-1.5'>
        <h3 className='break-words text-xl font-semibold lowercase'>
          {goal.name}
          <span className='sr-only'>{done ? ', done' : ', not done'}</span>
        </h3>
        {goal.type === 'COUNTABLE' && (
          <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
            <span className='text-base tabular-nums'>
              {value ?? 0}
              {goal.targetValue ? ` / ${goal.targetValue}` : ''}
            </span>
            {!!goal.targetValue && !goal.isReverse && (
              <Stops
                category={goal.category}
                value={value ?? 0}
                target={goal.targetValue}
              />
            )}
            {goal.isReverse && !!goal.targetValue && (
              <span className='text-sm text-muted-foreground'>or fewer</span>
            )}
          </div>
        )}
        <div className='flex items-center gap-2 text-sm text-muted-foreground'>
          <PeriodInfo goal={goal} today={today} />
        </div>
      </div>
      <div className='flex gap-2'>
        <Button
          variant='outline'
          className='h-10 rounded-none border-2 border-foreground px-4 hover:bg-foreground hover:text-background'
          onClick={onUpdate}
        >
          update
        </Button>
        <Button
          variant='ghost'
          size='icon'
          aria-label={`Delete ${goal.name}`}
          className='rounded-none text-muted-foreground hover:bg-destructive hover:text-destructive-foreground'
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

  const goalsNeedingAttention = goals.filter(goal =>
    needsAttention(goal, getCurrentValue(goal), today),
  )
  const categories = CATEGORIES.filter(category =>
    goals.some(goal => goal.category === category),
  )
  // Ignore a selected line once its last goal is gone.
  const active = categories.filter(category => selected.has(category))
  const visible = active.length > 0 ? active : categories

  if (isLoading) return null

  return (
    <div className='mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14'>
      <div className='space-y-10'>
        <header className='flex items-center justify-between'>
          <h1 className='text-6xl font-semibold sm:text-7xl'>goals</h1>
          <CreateGoalDialog />
        </header>

        {error ? (
          <p role='alert'>Your goals didn&apos;t load. Refresh to try again.</p>
        ) : null}

        {goalsNeedingAttention.length > 0 && (
          <section className='bg-black px-5 pb-5 pt-3 text-white sm:px-6'>
            <div className='border-t-2 border-white pt-3'>
              <h2 className='text-2xl font-semibold'>today&apos;s focus</h2>
              <ul className='mt-3'>
                {goalsNeedingAttention.map(goal => (
                  <li
                    key={goal.id}
                    className='flex items-center justify-between gap-4 py-2'
                  >
                    <div className='flex min-w-0 items-center gap-3'>
                      <LineBullet
                        category={goal.category}
                        className='h-8 w-8 text-base'
                      />
                      <span className='min-w-0 break-words text-lg lowercase'>
                        {goal.name}
                        {goal.type === 'COUNTABLE' && goal.targetValue && (
                          <span className='ml-3 whitespace-nowrap text-base tabular-nums text-white/70'>
                            {getCurrentValue(goal) ?? 0} / {goal.targetValue}
                          </span>
                        )}
                      </span>
                    </div>
                    <Button
                      className='h-10 shrink-0 rounded-none bg-white px-4 text-black hover:bg-white/85'
                      onClick={() => setSelectedGoal(goal)}
                    >
                      check in
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {categories.length > 1 && (
          <Filters
            categories={categories}
            selected={new Set(active)}
            onChange={setSelected}
          />
        )}

        {!error && goals.length === 0 && (
          <div className='border-t-4 border-foreground pt-6'>
            <p className='text-2xl font-semibold'>no stops yet</p>
            <p className='mt-1 text-muted-foreground'>
              Add a goal and it becomes the first stop on its line.
            </p>
          </div>
        )}

        <motion.div
          className='space-y-12'
          variants={staggerContainer}
          initial='hidden'
          animate='show'
          exit='exit'
        >
          {visible.map(category => (
            <section key={category}>
              <div className='flex items-center gap-4'>
                <LineBullet category={category} />
                <h2 className='text-3xl font-semibold'>
                  {category.toLowerCase()}
                </h2>
              </div>
              <ul className='relative'>
                <span
                  aria-hidden
                  className={cn(
                    'absolute bottom-0 left-4 top-0 w-2',
                    LINES[category].color,
                  )}
                />
                {goals
                  .filter(goal => goal.category === category)
                  .map(goal => (
                    <GoalStop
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
    </div>
  )
}
