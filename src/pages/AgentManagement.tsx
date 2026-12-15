import { useCallback, useEffect, useState } from 'react'
import { Search, Users, UserCheck, UserX, Plus } from 'lucide-react'
import { api } from '../lib/api'
import { type Agent } from '../lib/data'
import { useStore } from '../lib/store'
import { Badge, Button, Card, Confirm, Empty, PageHead, Skeleton, Tabs, cx, inputCls, td, th } from '../components/ui'

export default function AgentManagement() {
  const { go, toast } = useStore()
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [q, setQ] = useState('')
  const [agents, setAgents] = useState<Agent[]>([])
  const [loading, setLoading] = useState(true)
  const [toggleTarget, setToggleTarget] = useState<Agent | null>(null)
  const [toggling, setToggling] = useState(false)

  const load = useCallback(() => {
    setLoading(true)
    const params = new URLSearchParams({ status: statusFilter, q })
    api
      .get<{ agents: Agent[] }>(`/api/admin/agents?${params.toString()}`)
      .then((res) => setAgents(res.agents))
      .catch((ex) => toast('Error', ex instanceof Error ? ex.message : 'Unable to load agents.', 'error'))
      .finally(() => setLoading(false))
  }, [statusFilter, q, toast])

  useEffect(() => {
    const t = setTimeout(load, 140)
    return () => clearTimeout(t)
  }, [load])

  const confirmToggle = async () => {
    if (!toggleTarget) return
    const nextActive = toggleTarget.isActive === false
    setToggling(true)
    try {
      await api.put('/api/admin/agents', { id: toggleTarget.id, isActive: nextActive })
      toast(
        nextActive ? 'Agent Activated' : 'Agent Deactivated',
        `${toggleTarget.name} is now ${nextActive ? 'Active' : 'Inactive'}.`,
        nextActive ? 'success' : 'info',
      )
      load()
    } catch (ex) {
      toast('Status update failed', ex instanceof Error ? ex.message : 'Unable to update agent status.', 'error')
    } finally {
      setToggling(false)
    }
  }

  return (
    <>
      <PageHead
        crumbs={[{ label: 'Main Office' }, { label: 'Agent Management' }]}
        title="Agent Management"
        sub="View all agents, filter by active status, and activate or deactivate field agents."
        action={
          <Button onClick={() => go({ name: 'registration', tab: 'agent' })}>
            <Plus size={16} /> Register Agent
          </Button>
        }
      />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line p-5">
          <Tabs
            value={statusFilter}
            onChange={setStatusFilter}
            items={[
              { value: 'all', label: 'All', icon: <Users size={15} /> },
              { value: 'active', label: 'Active', icon: <UserCheck size={15} /> },
              { value: 'inactive', label: 'Inactive', icon: <UserX size={15} /> },
            ]}
          />

          <div className="relative w-full sm:w-80">
            <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink/35" />
            <input
              className={inputCls + ' pl-9'}
              placeholder="Search agent name, code, contact, email…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </div>

        {loading ? (
          <Skeleton rows={5} />
        ) : agents.length === 0 ? (
          <Empty
            title="No agents found"
            text="Try changing the status filter or clearing the search."
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setStatusFilter('all')
                  setQ('')
                }}
              >
                Reset filters
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  {['Code', 'Agent Name', 'Age', 'Contact Number', 'Email', 'Address', 'Plan Holders', 'Status', 'Actions'].map((c) => (
                    <th key={c} className={th}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {agents.map((a) => {
                  const active = a.isActive !== false
                  return (
                    <tr
                      key={a.id}
                      className={cx('cursor-pointer hover:bg-paper', !active && 'text-ink/60')}
                      onClick={() => go({ name: 'agent', id: a.id })}
                    >
                      <td className={cx(td, 'font-mono text-[12.5px]')}>{a.code}</td>
                      <td className={cx(td, 'font-medium')}>{a.name}</td>
                      <td className={td}>{a.age}</td>
                      <td className={td}>{a.contact}</td>
                      <td className={td}>{a.email}</td>
                      <td className={cx(td, 'max-w-[220px] truncate')}>{a.address}</td>
                      <td className={cx(td, 'font-mono')}>{a.holderCount ?? 0}</td>
                      <td className={td}>
                        <Badge>{active ? 'Active' : 'Inactive'}</Badge>
                      </td>
                      <td className={td} onClick={(e) => e.stopPropagation()}>
                        <div className="flex gap-1.5">
                          <Button size="sm" variant="subtle" onClick={() => go({ name: 'agent', id: a.id })}>
                            View
                          </Button>
                          <Button
                            size="sm"
                            variant={active ? 'ghost' : 'outline'}
                            className={active ? 'text-alert hover:!bg-alert-soft' : ''}
                            onClick={() => setToggleTarget(a)}
                          >
                            {active ? 'Deactivate' : 'Activate'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Confirm
        open={!!toggleTarget}
        onClose={() => setToggleTarget(null)}
        onConfirm={confirmToggle}
        busy={toggling}
        danger={toggleTarget?.isActive !== false}
        title={toggleTarget?.isActive !== false ? `Deactivate ${toggleTarget?.name}?` : `Activate ${toggleTarget?.name}?`}
        text={
          toggleTarget?.isActive !== false
            ? 'Inactive agents cannot be chosen for new registrations or new collections. Existing plan holders and historical ledger records remain visible and unchanged.'
            : 'This agent will become Active and available for new registrations, collections, and Agent Portal sign-in.'
        }
        confirmLabel={toggleTarget?.isActive !== false ? 'Deactivate' : 'Activate'}
      />
    </>
  )
}
