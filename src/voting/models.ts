import { DataTypes, Model } from "sequelize";
import { database } from "../configurations/database";
import { Application } from "../applicants/application/Application";
import { AdminUser } from "../admin/users/AdminUser";

// Mirrors migrations/V25__public_voting.sql.

export class Vote extends Model {}
Vote.init(
  {
    id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    applicationId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: Application, key: "id" },
      onDelete: "CASCADE",
    },
    emailHash: { type: DataTypes.STRING(64), allowNull: false },
    deviceHash: { type: DataTypes.STRING(64), allowNull: false },
    ipHash: { type: DataTypes.STRING(64), allowNull: true },
  },
  {
    sequelize: database,
    tableName: "Vote",
    timestamps: true,
    // These two are what actually enforce one vote per person.
    indexes: [
      { unique: true, fields: ["emailHash"], name: "Vote_emailHash_key" },
      { unique: true, fields: ["deviceHash"], name: "Vote_deviceHash_key" },
      { fields: ["applicationId"], name: "Vote_applicationId_idx" },
    ],
  },
);

export class VoteCode extends Model {}
VoteCode.init(
  {
    emailHash: { type: DataTypes.STRING(64), primaryKey: true },
    applicationId: { type: DataTypes.UUID, allowNull: false },
    codeHash: { type: DataTypes.STRING(100), allowNull: false },
    expiresAt: { type: DataTypes.DATE, allowNull: false },
    attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    sends: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    windowStartedAt: { type: DataTypes.DATE, allowNull: false },
    lastSentAt: { type: DataTypes.DATE, allowNull: false },
  },
  { sequelize: database, tableName: "VoteCode", timestamps: true },
);

export class VotingSetting extends Model {}
VotingSetting.init(
  {
    id: { type: DataTypes.INTEGER, primaryKey: true },
    opensAt: { type: DataTypes.DATE, allowNull: true },
    closesAt: { type: DataTypes.DATE, allowNull: true },
    // How voting codes are sent: "email", "sms" or "both".
    codeChannel: { type: DataTypes.STRING(10), allowNull: false, defaultValue: "both" },
    updatedBy: {
      type: DataTypes.UUID,
      allowNull: true,
      references: { model: AdminUser, key: "id" },
    },
  },
  { sequelize: database, tableName: "VotingSetting", timestamps: true },
);
