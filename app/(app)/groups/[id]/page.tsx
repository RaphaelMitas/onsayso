'use client';

import { useMutation, useQuery } from 'convex/react';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import type { GroupDetails } from '@/components/groups/AddPeople';
import { AddDirectoryGroup, AddPeople } from '@/components/groups/AddPeople';
import { ManageGroup } from '@/components/groups/ManageGroup';
import { useViewer } from '@/components/shell/viewer';
import { Button, IconButton } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { CloseIcon, PlusIcon } from '@/components/ui/icons';
import { LongList } from '@/components/ui/LongList';
import { GroupMark, PersonMark, ToolMark } from '@/components/ui/marks';
import { Problem } from '@/components/ui/Message';
import { notify } from '@/components/ui/Notice';
import { Missing, Page, PageLoading, Section } from '@/components/ui/Page';
import { Empty, Row, Rows, Tag } from '@/components/ui/Rows';
import { api } from '@/convex/_generated/api';
import { peopleWords } from '@/convex/lib/describe';
import { useRun } from '@/lib/useRun';
import { firstName, joinWords, levelLabel } from '@/lib/words';

type Member = GroupDetails['members'][number];
type Inner = GroupDetails['included'][number];

const PEOPLE = 'group-people';
const buttonId = (id: string) => `remove-${id}`;

function focusNear(next: Member | undefined) {
  document.getElementById(next ? buttonId(next.id) : PEOPLE)?.focus();
}

export default function GroupPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useViewer();
  const group = useQuery(api.groups.get, { groupId: id });
  const [adding, setAdding] = useState<'people' | 'group' | null>(null);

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
            <Button look="primary" onClick={() => setAdding('people')}>
              <PlusIcon className="size-4" />
              Add people
            </Button>
            <Button onClick={() => setAdding('group')}>Add a whole group</Button>
          </>
        )
      }
    >
      <Section title="What it opens">
        {group.tools.length > 0 ? (
          <LongList label="Pages of tools" search="Search tools" items={group.tools} read={({ name }) => name}>
            {(shown) => (
              <Rows>
                {shown.map((tool) => (
                  <Row
                    key={tool.slug}
                    href={`/tools/${tool.slug}`}
                    mark={<ToolMark slug={tool.slug} name={tool.name} />}
                    title={tool.name}
                    meta={levelLabel[tool.level]}
                  />
                ))}
              </Rows>
            )}
          </LongList>
        ) : (
          <Empty>
            Nothing yet. The owner of a tool can open it for this group, for example when someone in it asks for access.
          </Empty>
        )}
      </Section>

      <div id={PEOPLE} tabIndex={-1} className="outline-none">
        <Members group={group} />
      </div>

      {group.canManage && <ManageGroup group={group} />}

      {adding === 'people' && <AddPeople group={group} onClose={() => setAdding(null)} />}
      {adding === 'group' && <AddDirectoryGroup group={group} onClose={() => setAdding(null)} />}
    </Page>
  );
}

function Members({ group }: { group: GroupDetails }) {
  const { me } = useViewer();
  const addMember = useMutation(api.groups.addMember);
  const removeMember = useMutation(api.groups.removeMember);
  const { run, problem } = useRun();
  const [leaving, setLeaving] = useState<Inner | 'me' | null>(null);

  const undo = ({ id, name }: Member) =>
    void run(async () => {
      await addMember({ groupId: group.id, personId: id });
      notify(`${firstName(name)} is back in ${group.name}`);
    });

  const remove = (member: Member, shown: Member[]) =>
    run(async () => {
      const at = shown.indexOf(member);
      const near = [...shown.slice(at + 1), ...shown.slice(0, at).reverse()].find(({ isDirect }) => isDirect);
      const { stillThrough } = await removeMember({ groupId: group.id, personId: member.id });
      const isMe = member.id === me.id;
      const who = isMe ? 'You are' : `${firstName(member.name)} is`;
      const said = stillThrough
        ? `${who} still in ${group.name} through ${stillThrough}`
        : `${who} out of ${group.name}`;
      notify(said, isMe ? undefined : { label: 'Undo', onAction: () => undo(member) });
      focusNear(near);
    });

  return (
    <Section
      title={peopleWords(group.members.length)}
      note={group.members.length === 0 ? 'Nobody is in it yet. Whoever you add gets what the group opens.' : undefined}
    >
      <div className="grid gap-3">
        {group.included.length > 0 && (
          <Rows label="Whole groups in it">
            {group.included.map((inner) => (
              <Row
                key={inner.id}
                href={`/groups/${inner.id}`}
                mark={<GroupMark />}
                title={`Everyone in ${inner.name}`}
                meta={`${peopleWords(inner.size)}, from the company directory`}
                aside={
                  group.canManage && (
                    <IconButton label={`Remove everyone in ${inner.name}`} onClick={() => setLeaving(inner)}>
                      <CloseIcon className="size-4" />
                    </IconButton>
                  )
                }
              />
            ))}
          </Rows>
        )}
        <Problem>{problem}</Problem>
        <LongList
          label="Pages of people"
          search="Search the people in it"
          items={group.members}
          read={({ name, email, team }) => `${name} ${email} ${team ?? ''}`}
        >
          {(shown) => (
            <Rows label="People">
              {shown.map((member) => (
                <Row
                  key={member.id}
                  href={me.isAdmin ? `/access?who=${member.id}` : undefined}
                  mark={<PersonMark name={member.name} />}
                  title={member.name}
                  tag={member.isManager && <Tag>Runs this group</Tag>}
                  meta={[member.team, member.isDirect ? null : 'in it through another group']
                    .filter(Boolean)
                    .join(', ')}
                  aside={
                    group.canManage &&
                    member.isDirect && (
                      <IconButton
                        id={buttonId(member.id)}
                        label={member.id === me.id ? 'Leave this group' : `Remove ${member.name}`}
                        onClick={() => (member.id === me.id ? setLeaving('me') : void remove(member, shown))}
                      >
                        <CloseIcon className="size-4" />
                      </IconButton>
                    )
                  }
                />
              ))}
            </Rows>
          )}
        </LongList>
      </div>
      {leaving === 'me' && (
        <LeaveGroup
          group={group}
          onLeave={async () => {
            const mine = group.members.find(({ id }) => id === me.id);
            return mine ? await remove(mine, group.members) : true;
          }}
          problem={problem}
          onClose={() => setLeaving(null)}
        />
      )}
      {leaving && leaving !== 'me' && <RemoveInner group={group} inner={leaving} onClose={() => setLeaving(null)} />}
    </Section>
  );
}

type LeaveProps = {
  group: GroupDetails;
  problem: string | null;
  onLeave: () => Promise<boolean>;
  onClose: () => void;
};

function LeaveGroup({ group, problem, onLeave, onClose }: LeaveProps) {
  const { me } = useViewer();
  const tools = joinWords(group.tools.map((tool) => tool.name));
  return (
    <ConfirmDialog
      title={`Leave ${group.name}?`}
      confirm="Leave"
      danger
      pending={false}
      problem={problem}
      onConfirm={onLeave}
      onClose={onClose}
    >
      {tools && (
        <p>
          You lose {tools}, unless it is open for you another way. You can’t add yourself back while the group opens
          something you don’t have: an admin or whoever owns the tool has to help.
        </p>
      )}
      {group.manager?.id === me.id && <p>You still run the group and decide who is in it.</p>}
    </ConfirmDialog>
  );
}

function RemoveInner({ group, inner, onClose }: { group: GroupDetails; inner: Inner; onClose: () => void }) {
  const includeGroup = useMutation(api.groups.includeGroup);
  const { run, ...state } = useRun();
  const confirm = () =>
    run(async () => {
      await includeGroup({ groupId: group.id, includedId: inner.id, include: false });
      notify(`Everyone in ${inner.name} is out of ${group.name}`);
    });
  const tools = joinWords(group.tools.map((tool) => tool.name));
  return (
    <ConfirmDialog
      title={`Remove everyone in ${inner.name} from ${group.name}?`}
      confirm={`Remove ${peopleWords(inner.size)}`}
      danger
      onConfirm={confirm}
      onClose={onClose}
      {...state}
    >
      <p>
        {tools
          ? `They lose ${tools}, unless it is open to them another way.`
          : 'The group opens nothing, so no tool is lost.'}
      </p>
    </ConfirmDialog>
  );
}
