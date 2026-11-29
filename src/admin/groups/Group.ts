import { DataTypes, Model } from "sequelize";
import { database } from "../../configurations/database";
import { AdminUser } from "../users/AdminUser";

/**
 * A judging panel: a named set of contestants (GroupCandidate) assigned to
 * one or more judges (GroupJudge). Once a judge has at least one group,
 * they only see and may score the contestants in their own group(s) — see
 * admin/helpers/judge-groups.helpers.ts. Phase-agnostic: a group's
 * membership persists across stages, it isn't recreated per round.
 */
export interface GroupAttributes {
  id: string;
  name: string;
  createdBy?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export class Group extends Model<GroupAttributes> {}

Group.init(
  {
    id: {
      type: DataTypes.UUID,
      primaryKey: true,
      defaultValue: DataTypes.UUIDV4,
      allowNull: false,
    },
    name: { type: DataTypes.STRING(150), allowNull: false },
    createdBy: {
      type: DataTypes.UUID,
      allowNull: true,
      references: { model: AdminUser, key: "id" },
    },
  },
  {
    sequelize: database,
    tableName: "Group",
    timestamps: true,
  },
);

export default Group;
