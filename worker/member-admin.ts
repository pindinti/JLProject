import { neon } from "@neondatabase/serverless";
import type { WorkspaceRole } from "./authorization";
import type { WorkerEnvironment } from "./database";

export interface WorkspaceSummary {
  id: string;
  name: string;
  role: WorkspaceRole;
}

export interface MemberSummary {
  id: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  active: boolean;
}

export type UpdateResult = "updated" | "denied" | "not_found" | "last_admin" | "invalid" | "identity_unavailable";
export type AddResult = "added" | "duplicate" | "denied" | "missing_user";

export interface MemberAdminRepository {
  listOwnWorkspaces(authUserId: string): Promise<WorkspaceSummary[]>;
  listMembers(authUserId: string, workspaceId: string): Promise<MemberSummary[]>;
  updateMember(authUserId: string, workspaceId: string, membershipId: string,
    change: { role: WorkspaceRole } | { active: boolean }): Promise<UpdateResult>;
  findAuthUserIdByEmail(email: string): Promise<string | null>;
  addMember(authUserId: string, workspaceId: string, newUserId: string, role: WorkspaceRole): Promise<AddResult>;
}

export function createMemberAdminRepository(environment: WorkerEnvironment): MemberAdminRepository {
  if (!environment.DATABASE_URL) throw new Error("Worker database configuration is missing.");
  const sql = neon(environment.DATABASE_URL);

  return {
    async listOwnWorkspaces(authUserId) {
      const rows = await sql`
        SELECT workspace.id::text AS id, workspace.name, membership.role
        FROM public.workspace_memberships AS membership
        JOIN public.workspaces AS workspace ON workspace.id = membership.workspace_id
        WHERE membership.auth_user_id = ${authUserId}::uuid AND membership.active = true
        ORDER BY workspace.name, workspace.id
      `;
      return rows.map((row) => ({
        id: String(row["id"]), name: String(row["name"]), role: row["role"] as WorkspaceRole
      }));
    },
    async listMembers(authUserId, workspaceId) {
      const rows = await sql`
        SELECT membership.id::text AS id,
               COALESCE(NULLIF(actor.display_name, ''), actor.member_email) AS name,
               actor.member_email AS email,
               membership.role, membership.active
        FROM public.workspace_memberships AS membership
        JOIN public.application_actors AS actor ON actor.id = membership.auth_user_id
        WHERE membership.workspace_id = ${workspaceId}::uuid
          AND EXISTS (
            SELECT 1 FROM public.workspace_memberships AS actor
            WHERE actor.workspace_id = ${workspaceId}::uuid
              AND actor.auth_user_id = ${authUserId}::uuid
              AND actor.role = 'admin' AND actor.active = true
          )
        ORDER BY actor.display_name, membership.id
      `;
      return rows.map((row) => ({
        id: String(row["id"]), name: String(row["name"]), email: String(row["email"]),
        role: row["role"] as WorkspaceRole, active: row["active"] === true
      }));
    },
    async updateMember(authUserId, workspaceId, membershipId, change) {
      const role = "role" in change ? change.role : null;
      const active = "active" in change ? change.active : null;
      const rows = await sql`
        SELECT public.update_workspace_membership(
          ${authUserId}::uuid, ${workspaceId}::uuid, ${membershipId}::uuid,
          ${role}::text, ${active}::boolean
        ) AS result
      `;
      return rows[0]?.["result"] as UpdateResult;
    },
    async findAuthUserIdByEmail(email) {
      const rows = await sql`
        SELECT id::text AS id FROM neon_auth."user"
        WHERE lower(email) = ${email} LIMIT 2
      `;
      return rows.length === 1 ? String(rows[0]?.["id"]) : null;
    },
    async addMember(authUserId, workspaceId, newUserId, role) {
      const rows = await sql`
        SELECT public.add_workspace_membership(
          ${authUserId}::uuid, ${workspaceId}::uuid, ${newUserId}::uuid, ${role}::text
        ) AS result
      `;
      return rows[0]?.["result"] as AddResult;
    }
  };
}
