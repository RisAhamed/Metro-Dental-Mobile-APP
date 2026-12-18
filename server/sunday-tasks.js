import { db, tx } from './db.js'
import { assertClinic, istDate, nextId } from './clinic.js'
import { ApiError } from './util.js'

export function isClinicSunday(now) {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', weekday: 'short' }).format(now) === 'Sun'
}

export async function sundayTasks(user, query, now = new Date()) {
  if (user.role !== 'ASSISTANT_DOCTOR') throw new ApiError(403, 'Assistant doctor access required')
  assertClinic(user, query.clinicId)
  const date = istDate(now)
  const [tasks, completed] = await Promise.all([
    db.query('SELECT id,name,amount,description FROM sunday_tasks WHERE is_active ORDER BY name'),
    db.query(`SELECT incentive_id,task_type_id,task_type_name,amount FROM incentive_records
      WHERE recipient_user_id=$1 AND date_string=$2 AND type='SUNDAY_TASK'`, [user.id, date]),
  ])
  return { date, isSunday: isClinicSunday(now), tasks: tasks.rows, completed: completed.rows }
}

export async function completeSundayTask(user, body, now = new Date()) {
  if (user.role !== 'ASSISTANT_DOCTOR') throw new ApiError(403, 'Assistant doctor access required')
  assertClinic(user, body.clinicId)
  if (!isClinicSunday(now)) throw new ApiError(400, 'Sunday tasks can only be completed on Sunday')
  if (!body.taskId) throw new ApiError(400, 'Choose a task')
  const date = istDate(now)
  return tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['sunday-task:' + user.id + ':' + date])
    const task = (await c.query('SELECT id,name,amount FROM sunday_tasks WHERE id=$1 AND is_active', [body.taskId])).rows[0]
    if (!task) throw new ApiError(404, 'Task not found or inactive')
    const existing = await c.query(`SELECT 1 FROM incentive_records WHERE recipient_user_id=$1
      AND date_string=$2 AND type='SUNDAY_TASK' AND task_type_id=$3`, [user.id, date, task.id])
    if (existing.rowCount) throw new ApiError(409, 'This task has already been completed today')
    const amount = Number(task.amount)
    if (!Number.isFinite(amount) || amount < 0) throw new ApiError(400, 'Invalid task amount')
    const incentiveId = await nextId(c, 'incentives', 'INC-', 6)
    await c.query(`INSERT INTO incentive_records (incentive_id,recipient_user_id,recipient_user_name,clinic_id,type,amount,
      date,date_string,task_type_id,task_type_name,description,created_by)
      VALUES ($1,$2,$3,$4,'SUNDAY_TASK',$5,$6,$7,$8,$9,$10,$2)`,
    [incentiveId, user.id, user.name, body.clinicId, amount, now, date, task.id, task.name, 'Sunday task completed: ' + task.name])
    const entryId = [user.id, body.clinicId, date].join('_')
    await c.query(`INSERT INTO payroll_entries (entry_id,user_id,user_name,user_role,clinic_id,date,date_string,is_sunday,
      total_day_earning,ad_sunday_incentives,ad_sunday_tasks_count)
      VALUES ($1,$2,$3,$4,$5,$6,$7,true,0,$8,1)
      ON CONFLICT (entry_id) DO UPDATE SET ad_sunday_incentives=coalesce(payroll_entries.ad_sunday_incentives,0)+EXCLUDED.ad_sunday_incentives,
      ad_sunday_tasks_count=coalesce(payroll_entries.ad_sunday_tasks_count,0)+1,updated_at=now()`,
    [entryId, user.id, user.name, user.role, body.clinicId, now, date, amount])
    const notificationId = await nextId(c, 'notifications', 'NOTIF-', 6)
    await c.query(`INSERT INTO notifications (notif_id,user_id,type,title,message,link,clinic_id,is_read,created_at)
      VALUES ($1,$2,'SUNDAY_TASK','Sunday task incentive',$3,'/clinic/attendance?view=mine',$4,false,now())`,
    [notificationId, user.id, 'Incentive credited for ' + task.name, body.clinicId])
    return { __status: 201, data: { incentiveId, taskId: task.id, taskName: task.name, amount, date } }
  })
}
