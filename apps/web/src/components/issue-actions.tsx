'use client';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import {
  assignmentSchema,
  entityDTOSchema,
  noteSchema,
  transitionSchema,
  verificationSchema,
  visibilitySchema,
  userSchema,
  statusLabels,
  type IssueDetail,
} from '@civiq/shared';
import { accountOptions, friendlyError } from '@/lib/account-api';
import { ActionForm } from './action-form';
import { MediaUploader } from './media-uploader';

const entities = z.object({ data: z.array(entityDTOSchema) });
const usersSchema = z.object({ data: z.array(userSchema) });
export function IssueActions({
  detail,
  csrfToken,
  token,
  onChange,
}: {
  detail: IssueDetail;
  csrfToken?: string;
  token?: string;
  onChange: () => void | Promise<void>;
}) {
  const id = detail.issue.publicId;
  return (
    <div className="issue-actions">
      {detail.access === 'AUTHORITY' && (
        <>
          {!!detail.allowedTransitions.length && (
            <section className="panel">
              <h2>Update the work</h2>
              <ActionForm
                key={`transition:${detail.issue.version}`}
                path={`authority/issues/${id}/transitions`}
                csrfToken={csrfToken}
                label="Update status"
                onSuccess={onChange}
                build={(data) =>
                  transitionSchema.parse({
                    toStatus: data.get('toStatus'),
                    publicNote: data.get('publicNote'),
                    expectedVersion: detail.issue.version,
                  })
                }
              >
                <div className="field">
                  <label htmlFor="toStatus">Next status</label>
                  <select id="toStatus" name="toStatus">
                    {detail.allowedTransitions.map((s) => (
                      <option key={s} value={s}>
                        {statusLabels[s]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="publicNote">
                    Public update / repair description
                  </label>
                  <textarea
                    id="publicNote"
                    name="publicNote"
                    rows={3}
                    maxLength={2000}
                  />
                </div>
                <p className="field-help">
                  A repair description and new after-fix evidence are required
                  before requesting verification.
                </p>
              </ActionForm>
            </section>
          )}
          {['IN_PROGRESS', 'INSPECTED', 'REOPENED'].includes(
            detail.issue.status,
          ) && (
            <section className="panel">
              <h2>After-fix evidence</h2>
              <MediaUploader
                context={{
                  kind: 'AFTER',
                  issuePublicId: id,
                  csrfToken: csrfToken ?? '',
                }}
                onChange={(ids, busy) => {
                  if (ids.length && !busy) void onChange();
                }}
              />
            </section>
          )}
        </>
      )}
      {detail.canVerify && (
        <section className="panel verification-panel">
          <h2>Does the repair solve it?</h2>
          <p>
            Review the after-fix photos. Your confirmation is separate from the
            authority’s repair update.
          </p>
          <ActionForm
            path={`issues/${id}/verification`}
            csrfToken={csrfToken}
            issueToken={token}
            label="Submit verification"
            onSuccess={onChange}
            build={(data) =>
              verificationSchema.parse({
                resolution: data.get('resolution'),
                comment: data.get('comment'),
                expectedVersion: detail.issue.version,
                ...(data.get('rating')
                  ? { rating: Number(data.get('rating')) }
                  : {}),
              })
            }
            confirm="Record your verification? Confirming closes the report. Partial resolution and reopening return it for more work."
          >
            <div className="field">
              <label htmlFor="resolution">Your decision</label>
              <select id="resolution" name="resolution">
                <option value="CONFIRMED">The issue is fixed</option>
                <option value="PARTIAL">
                  Partly fixed; more work is needed
                </option>
                <option value="REOPENED">Not fixed; reopen</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="verification-comment">Comment / reason</label>
              <textarea
                id="verification-comment"
                name="comment"
                rows={3}
                maxLength={2000}
              />
              <small>
                At least 5 characters are required when reopening or marking
                partial resolution.
              </small>
            </div>
            <div className="field">
              <label htmlFor="rating">Optional rating</label>
              <select name="rating" id="rating">
                <option value="">No rating</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} / 5
                  </option>
                ))}
              </select>
            </div>
          </ActionForm>
        </section>
      )}
      {detail.access === 'ADMIN' && (
        <AdminIssueActions
          detail={detail}
          csrfToken={csrfToken ?? ''}
          onChange={onChange}
        />
      )}
      {['AUTHORITY', 'ADMIN'].includes(detail.access) && (
        <section className="panel">
          <h2>Add a note</h2>
          <ActionForm
            path={`${detail.access === 'ADMIN' ? 'admin' : 'authority'}/issues/${id}/notes`}
            csrfToken={csrfToken}
            label="Add note"
            onSuccess={onChange}
            build={(data) =>
              noteSchema.parse({
                text: data.get('text'),
                visibility: data.get('noteVisibility'),
              })
            }
          >
            <div className="field">
              <label htmlFor="note-text">Note</label>
              <textarea
                id="note-text"
                name="text"
                rows={3}
                required
                maxLength={2000}
              />
            </div>
            <div className="field">
              <label htmlFor="noteVisibility">Who can see this?</label>
              <select id="noteVisibility" name="noteVisibility">
                <option value="INTERNAL">Internal staff only</option>
                <option value="PUBLIC">Public update</option>
              </select>
            </div>
          </ActionForm>
        </section>
      )}
    </div>
  );
}
function AdminIssueActions({
  detail,
  csrfToken,
  onChange,
}: {
  detail: IssueDetail;
  csrfToken: string;
  onChange: () => void | Promise<void>;
}) {
  const [departments, setDepartments] = useState<
    z.infer<typeof entityDTOSchema>[]
  >([]);
  const [wards, setWards] = useState<z.infer<typeof entityDTOSchema>[]>([]);
  const [users, setUsers] = useState<z.infer<typeof userSchema>[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    Promise.all([
      accountOptions('admin/departments', entities.parse),
      accountOptions('admin/wards', entities.parse),
      accountOptions(
        'admin/users',
        z.object({ data: z.array(userSchema) }).parse,
      ),
    ])
      .then(([d, w, u]) => {
        setDepartments(entities.parse(d).data.filter((x) => x.isActive));
        setWards(entities.parse(w).data.filter((x) => x.isActive));
        setUsers(
          usersSchema
            .parse(u)
            .data.filter((x) => x.isActive && x.role === 'AUTHORITY'),
        );
      })
      .catch((failure: unknown) =>
        setError(friendlyError(failure, 'Unable to load assignments.')),
      );
  }, []);
  return (
    <>
      {detail.issue.status !== 'CITIZEN_CONFIRMED' && (
        <section className="panel">
          <h2>Assign / reassign</h2>
          {error && <p role="alert">{error}</p>}
          <p>
            Staff must have the selected department and ward in their
            jurisdiction. Set up jurisdiction and staff scopes in the dashboard
            first.
          </p>
          <ActionForm
            path={`admin/issues/${detail.issue.publicId}/assignments`}
            csrfToken={csrfToken}
            label="Save assignment"
            onSuccess={onChange}
            disabled={!departments.length || !wards.length || !users.length}
            build={(data) =>
              assignmentSchema.parse({
                departmentId: data.get('departmentId'),
                wardId: data.get('wardId'),
                authorityUserId: data.get('authorityUserId'),
                reason: data.get('reason'),
                expectedVersion: detail.issue.version,
              })
            }
          >
            <div className="field">
              <label htmlFor="assign-department">Department</label>
              <select
                id="assign-department"
                name="departmentId"
                defaultValue={detail.issue.department?.id ?? ''}
                required
              >
                <option value="" disabled>
                  Choose department
                </option>
                {departments.map((d) => (
                  <option value={d.id} key={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="assign-ward">Ward</label>
              <select
                id="assign-ward"
                name="wardId"
                defaultValue={detail.issue.ward?.id ?? ''}
                required
              >
                <option value="" disabled>
                  Choose ward
                </option>
                {wards.map((w) => (
                  <option value={w.id} key={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="assign-authority">Authority staff</label>
              <select
                id="assign-authority"
                name="authorityUserId"
                defaultValue={detail.assignedAuthorityId ?? ''}
                required
              >
                <option value="" disabled>
                  Choose staff member
                </option>
                {users.map((u) => (
                  <option value={u.id} key={u.id}>
                    {u.name} ({u.email})
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="assign-reason">Assignment reason</label>
              <textarea
                id="assign-reason"
                name="reason"
                required
                minLength={5}
                maxLength={1000}
              />
            </div>
          </ActionForm>
        </section>
      )}
      <section className="panel">
        <h2>Public visibility</h2>
        <p>
          Hiding a report removes it from public lists and maps. The report,
          evidence and audit history are retained.
        </p>
        <ActionForm
          path={`admin/issues/${detail.issue.publicId}/visibility`}
          method="PATCH"
          csrfToken={csrfToken}
          label={
            detail.issue.visibility === 'PUBLIC'
              ? 'Hide report'
              : 'Make report public'
          }
          onSuccess={onChange}
          build={(data) =>
            visibilitySchema.parse({
              visibility:
                detail.issue.visibility === 'PUBLIC' ? 'HIDDEN' : 'PUBLIC',
              reason: data.get('visibilityReason'),
            })
          }
        >
          <div className="field">
            <label htmlFor="visibilityReason">Moderation reason</label>
            <textarea
              id="visibilityReason"
              name="visibilityReason"
              required
              minLength={5}
              maxLength={1000}
            />
          </div>
        </ActionForm>
      </section>
    </>
  );
}
