'use client';

import { useMutation, useQuery } from 'convex/react';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import type { GroupDetails } from '@/components/groups/AddPerson';
import { AddDirectoryGroup, AddPerson } from '@/components/groups/AddPerson';
import { ManageGroup } from '@/components/groups/ManageGroup';
import { useViewer } from '@/components/shell/viewer';
import { Button, IconButton } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { CloseIcon, PlusIcon } from '@/components/ui/icons';
import { GroupMark, PersonMark, ToolMark } from '@/components/ui/marks';
import { Missing, Page, PageLoading, Section } from '@/components/ui/Page';
import { Empty, Row, Rows, Tag } from '@/components/ui/Rows';
import { api } from '@/convex/_generated/api';
import { peopleWords } from '@/convex/lib/describe';
import { useRun } from '@/lib/useRun';
import { firstName, joinWords, levelLabel } from '@/lib/words';

type Leaver = { type: 'person' | 'group'; id: string; name: string; remove: () => Promise<null> };

export default function GroupPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useViewer();
  const group = useQuery(api.groups.get, { groupId: id });
  const removeMember = useMutation(api.groups.removeMember);
  const includeGroup = useMutation(api.groups.includeGroup);
  const [adding, setAdding] = useState<'person' | 'group' | null>(null);
  const [leaver, setLeaver] = useState<Leaver | null>(null);

  if (group === undefined) return <PageLoading title="Group" />;
  if (group === null) return <Missing title="This group isn’t here">It may have been removed.</Missing>;

  const runner = group.manager?.id === me.id ? 'you' : group.manager?.name;
  return (
    <Page
      back={{ href: '/groups', label: 'Groups' }}
      mark={<GroupMark size="large" />}
      title={group.name}
      intro={
        group.source === 'directory'
          ? 'From the company directory. Who is in it changes there, usually in HR or IT.'
          : `Made here, run by ${runner ?? 'an admin'}.`
      }
      actions={
        group.canManage && (
          <>
            <Button look="primary" onClick={() => setAdding('person')}>
              <PlusIcon className="size-4" />
              Add someone
            </Button>
            <Button onClick={() => setAdding('group')}>Add a whole group</Button>
          </>
        )
      }
    >
      <Section title="What it opens">
        {group.tools.length > 0 ? (
          <Rows>
            {group.tools.map((tool) => (
              <Row
                key={tool.slug}
                href={`/tools/${tool.slug}`}
                mark={<ToolMark slug={tool.slug} name={tool.name} />}
                title={tool.name}
                meta={levelLabel[tool.level]}
              />
            ))}
          </Rows>
        ) : (
          <Empty>
            Nothing yet. The owner of a tool can open it for this group, for example when someone in it asks for access.
          </Empty>
        )}
      </Section>

      <Section title={peopleWords(group.members.length)}>
        <Rows>
          {group.included.map((inner) => (
            <Row
              key={inner.id}
              href={`/groups/${inner.id}`}
              mark={<GroupMark />}
              title={`Everyone in ${inner.name}`}
              meta={`${peopleWords(inner.size)}, from the company directory`}
              aside={
                group.canManage && (
                  <IconButton
                    label={`Remove everyone in ${inner.name}`}
                    onClick={() =>
                      setLeaver({
                        type: 'group',
                        id: inner.id,
                        name: `everyone in ${inner.name}`,
                        remove: () => includeGroup({ groupId: group.id, includedId: inner.id, include: false }),
                      })
                    }
                  >
                    <CloseIcon className="size-4" />
                  </IconButton>
                )
              }
            />
          ))}
          {group.members.map((member) => (
            <Row
              key={member.id}
              mark={<PersonMark name={member.name} />}
              title={member.name}
              tag={member.isManager && <Tag>Runs this group</Tag>}
              meta={[member.team, member.isDirect ? null : 'in it through another group'].filter(Boolean).join(', ')}
              aside={
                group.canManage &&
                member.isDirect &&
                !member.isManager && (
                  <IconButton
                    label={`Remove ${member.name}`}
                    onClick={() =>
                      setLeaver({
                        type: 'person',
                        id: member.id,
                        name: firstName(member.name),
                        remove: () => removeMember({ groupId: group.id, personId: member.id }),
                      })
                    }
                  >
                    <CloseIcon className="size-4" />
                  </IconButton>
                )
              }
            />
          ))}
        </Rows>
      </Section>

      {group.canManage && <ManageGroup group={group} />}

      {adding === 'person' && <AddPerson group={group} onClose={() => setAdding(null)} />}
      {adding === 'group' && <AddDirectoryGroup group={group} onClose={() => setAdding(null)} />}
      {leaver && <RemoveLeaver group={group} leaver={leaver} onClose={() => setLeaver(null)} />}
    </Page>
  );
}

type RemoveLeaverProps = { group: GroupDetails; leaver: Leaver; onClose: () => void };

function RemoveLeaver({ group, leaver, onClose }: RemoveLeaverProps) {
  const { run, ...state } = useRun();
  const confirm = () =>
    run(async () => {
      await leaver.remove();
      onClose();
    });
  const isGroup = leaver.type === 'group';
  const tools = joinWords(group.tools.map((tool) => tool.name));
  return (
    <ConfirmDialog
      title={`Remove ${leaver.name} from ${group.name}?`}
      confirm="Remove"
      danger
      onConfirm={() => void confirm()}
      onClose={onClose}
      {...state}
    >
      <p>
        {tools
          ? `${isGroup ? 'They lose' : `${leaver.name} loses`} ${tools}, unless it is open to them another way.`
          : 'The group opens nothing, so no tool is lost.'}
      </p>
    </ConfirmDialog>
  );
}
