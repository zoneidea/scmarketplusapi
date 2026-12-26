CREATE DATABASE IF NOT EXISTS scmarketplus_phase1_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE scmarketplus_phase1_test;
CREATE TABLE IF NOT EXISTS btmember (
  mb_Id INT PRIMARY KEY AUTO_INCREMENT, mb_Status CHAR(1) NOT NULL,
  UUID VARCHAR(255), devicename VARCHAR(255), loginStatus CHAR(1), token VARCHAR(255),
  mb_UserName VARCHAR(25), mb_Email VARCHAR(255), mb_Email_hash CHAR(64),
  mb_Name VARCHAR(255), mb_Type VARCHAR(10), mb_Password VARCHAR(255)
) ENGINE=InnoDB;
ALTER TABLE btmember
  ADD COLUMN IF NOT EXISTS mb_UserName VARCHAR(25),
  ADD COLUMN IF NOT EXISTS mb_Email VARCHAR(255),
  ADD COLUMN IF NOT EXISTS mb_Email_hash CHAR(64),
  ADD COLUMN IF NOT EXISTS mb_Name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS mb_Type VARCHAR(10),
  ADD COLUMN IF NOT EXISTS mb_Password VARCHAR(255);

-- Schema only: no production records copied.
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_UserName` varchar(25) NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Password` varchar(255) NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `token` varchar(255) NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Name` char(150) NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Fristname` char(150) NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Lastname` char(150) NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Type` char(2) NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_IDCard` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_ImageIDCard` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_IDCorporate` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_BranchID` varchar(20) NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_BranchName` varchar(150) NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_receipt_Name` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_receipt_ID` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_receipt_Image` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_receipt_Office` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_receipt_Tel` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_receipt_Email` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_acc_Name` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_acc_Tel` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Address` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Soi` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Road` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Tumbon` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Amphur` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Province` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Zipcode` varchar(255) NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Country` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_ContactName` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Tel` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Fax` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Email` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Email_hash` char(64) NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Website` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Lineid` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Facebook` text NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Detail` longtext NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Remark` longtext NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Status` char(1) NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `mb_Time` timestamp NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `acceptStatus` tinyint(11) NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `loginStatus` char(1) NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `UUID` varchar(255) NULL;
ALTER TABLE btmember ADD COLUMN IF NOT EXISTS `devicename` varchar(255) NULL;
CREATE TABLE IF NOT EXISTS tbusersystem (
 tb_id INT AUTO_INCREMENT PRIMARY KEY, tb_User CHAR(20) NOT NULL, tb_Password VARCHAR(255) NOT NULL,
 tb_IdCard TEXT NOT NULL, tb_Name CHAR(30) NOT NULL, tb_Sername CHAR(30) NOT NULL,
 tb_levelManage INT NOT NULL DEFAULT 1, tb_Status CHAR(1) NOT NULL DEFAULT 'Y', bu_Id INT NOT NULL,
 tb_timeIn TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS tbusersystem_type (
 system_type_id INT PRIMARY KEY, system_type_name CHAR(150) NOT NULL, system_type_status INT NOT NULL
) ENGINE=InnoDB;
