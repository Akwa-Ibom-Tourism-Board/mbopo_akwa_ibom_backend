import { DataTypes, Model } from "sequelize";
import { database } from "../../configurations/database";
import { Group } from "./Group";
import { Application } from "../../applicants/application/Application";

// One row per (group, contestant). Keyed on Application id, same as
// JudgeScore — a contestant only ever has one Application, so this is the
// stable id for "this submitted candidate" throughout judging.
export interface GroupCandidateAttributes {
  id: string;
  groupId: string;
  applicationId: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export class GroupCandidate extends Model<GroupCandidateAttributes> {}

GroupCandidate.init(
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
    applicationId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: Application, key: "id" },
    },
  },
  {
    sequelize: database,
    tableName: "GroupCandidate",
    timestamps: true,
    indexes: [
      {
        unique: true,
        fields: ["groupId", "applicationId"],
        name: "GroupCandidate_group_application_key",
      },
    ],
  },
);

export default GroupCandidate;
