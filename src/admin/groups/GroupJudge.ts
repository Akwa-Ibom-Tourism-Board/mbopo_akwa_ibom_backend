import { DataTypes, Model } from "sequelize";
import { database } from "../../configurations/database";
import { Group } from "./Group";
import { AdminUser } from "../users/AdminUser";

// One row per (group, judge) — more than one judge can be in the same
// group, and (though the admin UI may not expose it) a judge could belong
// to more than one group.
export interface GroupJudgeAttributes {
  id: string;
  groupId: string;
  judgeId: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export class GroupJudge extends Model<GroupJudgeAttributes> {}

GroupJudge.init(
  {
    id: {
      type: DataTypes.UUID,
      primaryKey: true,
      defaultValue: DataTypes.UUIDV4,
      allowNull: false,
    },
    groupId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: Group, key: "id" },
    },
    judgeId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: AdminUser, key: "id" },
    },
  },
  {
    sequelize: database,
    tableName: "GroupJudge",
    timestamps: true,
    indexes: [
      {
        unique: true,
        fields: ["groupId", "judgeId"],
        name: "GroupJudge_group_judge_key",
      },
    ],
  },
);

export default GroupJudge;
