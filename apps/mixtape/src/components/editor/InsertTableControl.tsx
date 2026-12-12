'use client'

import { useEffect, useState } from 'react'
import type { Editor } from '@tiptap/react'
import { Menu, Portal } from '@chakra-ui/react'
import { IconTable } from '@tabler/icons-react'
import EditorToolbarButton from './EditorToolbarButton'

/**
 * Toolbar control for tables (sits right of Insert image).
 * Outside a table: one click inserts a 3x3 table with a header row.
 * Inside a table: the same button opens a menu of row/column/table actions.
 */
export function InsertTableControl({ editor }: { editor: Editor }) {
  const [, setTick] = useState(0)
  useEffect(() => {
    const notify = () => setTick(tick => tick + 1)
    editor.on('selectionUpdate', notify)
    editor.on('transaction', notify)
    return () => {
      editor.off('selectionUpdate', notify)
      editor.off('transaction', notify)
    }
  }, [editor])

  if (!editor.schema.nodes.table) return null
  const editable = editor.isEditable
  const inTable = editor.isActive('table')
  const can = () => editor.can()
  const run = (action: (chain: ReturnType<Editor['chain']>) => ReturnType<Editor['chain']>) =>
    () => { action(editor.chain().focus()).run() }

  if (!inTable) {
    return (
      <EditorToolbarButton
        tooltip="Insert table"
        icon={<IconTable size={16} />}
        size="xs"
        tabIndex={-1}
        disabled={!editable || !can().insertTable({ rows: 3, cols: 3, withHeaderRow: true })}
        onMouseDown={event => event.preventDefault()}
        onClick={run(chain => chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }))}
      />
    )
  }

  const items: Array<{ value: string; label: string; enabled: boolean; action: () => void; danger?: boolean }> = [
    { value: 'row-before', label: 'Add row above', enabled: can().addRowBefore(), action: run(c => c.addRowBefore()) },
    { value: 'row-after', label: 'Add row below', enabled: can().addRowAfter(), action: run(c => c.addRowAfter()) },
    { value: 'col-before', label: 'Add column left', enabled: can().addColumnBefore(), action: run(c => c.addColumnBefore()) },
    { value: 'col-after', label: 'Add column right', enabled: can().addColumnAfter(), action: run(c => c.addColumnAfter()) },
    { value: 'header-row', label: 'Toggle header row', enabled: can().toggleHeaderRow(), action: run(c => c.toggleHeaderRow()) },
    { value: 'del-row', label: 'Delete row', enabled: can().deleteRow(), action: run(c => c.deleteRow()), danger: true },
    { value: 'del-col', label: 'Delete column', enabled: can().deleteColumn(), action: run(c => c.deleteColumn()), danger: true },
    { value: 'del-table', label: 'Delete table', enabled: can().deleteTable(), action: run(c => c.deleteTable()), danger: true },
  ]

  return (
    <Menu.Root positioning={{ placement: 'bottom-start' }}>
      <Menu.Trigger asChild>
        <span>
          <EditorToolbarButton
            tooltip="Table actions"
            icon={<IconTable size={16} />}
            size="xs"
            tabIndex={-1}
            isActive
            disabled={!editable}
            onMouseDown={event => event.preventDefault()}
            onClick={() => {}}
          />
        </span>
      </Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content className="itbl-menu">
            {items.map(item => (
              <Menu.Item
                key={item.value}
                value={item.value}
                disabled={!item.enabled}
                color={item.danger ? 'red.500' : undefined}
                onClick={item.action}
              >
                {item.label}
              </Menu.Item>
            ))}
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  )
}
