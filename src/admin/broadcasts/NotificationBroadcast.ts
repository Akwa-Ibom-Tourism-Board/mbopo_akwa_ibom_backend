import { DataTypes, Model } from "sequelize";
import { database } from "../../configurations/database";
import { AdminUser } from "../users/AdminUser";

export type AudienceKind =
  | "all"
  | "submitted"
  | "drafts"
  | "not_started"
  | "status"
  | "groups"
  | "users";

export interface Audience {
  kind: AudienceKind;
  statuses?: string[];
  groupIds?: string[];
  userIds?: string[];
}

export interface NotificationBroadcastAttributes {
  id: string;
  title: string;
  body: string;
  audience: Audience;
  audienceLabel: string;
  recipientCount: number;
  sendEmail: boolean;
  createdBy?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

// One row per staff-sent notification — the history. The per-user copies
// live in the ordinary Notification table (see migrations/V23).
export class NotificationBroadcast extends Model<NotificationBroadcastAttributes> {}

NotificationBroadcast.init(
  {
    id: {
      type: DataTypes.UUID,
      primaryKey: true,
      defaultValue: DataTypes.UUIDV4,
      allowNull: false,
    },
    title: { type: DataTypes.STRING(150), allowNull: false },
    body: { type: DataTypes.TEXT, allowNull: false },
    audience: { type: DataTypes.JSONB, allowNull: false },
    audienceLabel: { type: DataTypes.STRING(255), allowNull: false },
    recipientCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    sendEmail: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    createdBy: {
      type: DataTypes.UUID,
      allowNull: true,
      references: { model: AdminUser, key: "id" },
    },
  },
  {
    sequelize: database,
    tableName: "NotificationBroadcast",
    timestamps: true,
    indexes: [{ fields: ["createdAt"] }],
  },
);

export default NotificationBroadcast;
