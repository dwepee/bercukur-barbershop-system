package services

import (
	"errors"
	"os"
	"strings"

	"bercukur-api/internal/models"
	"bercukur-api/internal/utils"

	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

type AuthService struct {
	db *gorm.DB
}

func NewAuthService(db *gorm.DB) *AuthService {
	return &AuthService{db: db}
}

type RegisterAdminInput struct {
	FullName   string `json:"full_name" binding:"required,min=2"`
	Email      string `json:"email" binding:"required,email"`
	Phone      string `json:"phone" binding:"required,min=8"`
	Password   string `json:"password" binding:"required,min=6"`
	InviteCode string `json:"invite_code" binding:"required"`
}

type RegisterBarberInput struct {
	FullName   string `json:"full_name" binding:"required,min=2"`
	Email      string `json:"email" binding:"required,email"`
	Phone      string `json:"phone" binding:"required,min=8"`
	Password   string `json:"password" binding:"required,min=6"`
	InviteCode string `json:"invite_code" binding:"required"`
	Specialty  string `json:"specialty"`
	Bio        string `json:"bio"`
	PhotoURL   string `json:"photo_url"`
}

type LoginInput struct {
	Email    string `json:"email" binding:"required,email"`
	Password string `json:"password" binding:"required"`
}

type AuthResponse struct {
	Token string      `json:"token"`
	User  models.User `json:"user"`
}

func (s *AuthService) RegisterAdmin(input RegisterAdminInput) (*models.User, error) {
	expectedInvite := strings.TrimSpace(os.Getenv("ADMIN_INVITE_CODE"))
	providedInvite := strings.TrimSpace(input.InviteCode)
	if expectedInvite == "" || providedInvite != expectedInvite {
		return nil, errors.New("INVALID_INVITE_CODE")
	}

	email := strings.ToLower(strings.TrimSpace(input.Email))
	phone := strings.TrimSpace(input.Phone)

	var existing int64
	if err := s.db.Model(&models.User{}).
		Where("LOWER(email) = ? OR phone = ?", email, phone).
		Count(&existing).Error; err != nil {
		return nil, err
	}
	if existing > 0 {
		return nil, errors.New("DUPLICATE_USER")
	}

	hashed, err := bcrypt.GenerateFromPassword([]byte(input.Password), bcrypt.DefaultCost)
	if err != nil {
		return nil, err
	}

	user := models.User{
		FullName:     strings.TrimSpace(input.FullName),
		Email:        email,
		Phone:        phone,
		PasswordHash: string(hashed),
		Role:         "admin",
		IsActive:     true,
	}

	if err := s.db.Create(&user).Error; err != nil {
		if isDuplicateKeyError(err) {
			return nil, errors.New("DUPLICATE_USER")
		}
		return nil, err
	}

	return &user, nil
}

func (s *AuthService) Login(input LoginInput) (*AuthResponse, error) {
	email := strings.ToLower(strings.TrimSpace(input.Email))

	var user models.User
	if err := s.db.Preload("Barber").Where("LOWER(email) = ?", email).First(&user).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("INVALID_CREDENTIALS")
		}
		return nil, err
	}

	if !user.IsActive {
		return nil, errors.New("ACCOUNT_INACTIVE")
	}

	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(input.Password)); err != nil {
		return nil, errors.New("INVALID_CREDENTIALS")
	}

	var barberID *uuid.UUID
	if user.Role == "barber" && user.Barber != nil {
		id := user.Barber.ID
		barberID = &id
	}

	token, err := utils.GenerateToken(user.ID, user.Role, barberID)
	if err != nil {
		return nil, err
	}

	return &AuthResponse{
		Token: token,
		User:  user,
	}, nil
}

func (s *AuthService) GetMe(userID uuid.UUID) (*models.User, error) {
	var user models.User
	if err := s.db.Preload("Barber").Where("id = ?", userID).First(&user).Error; err != nil {
		return nil, err
	}
	return &user, nil
}

func (s *AuthService) RegisterBarber(input RegisterBarberInput) (*models.Barber, error) {
	expectedInvite := strings.TrimSpace(os.Getenv("BARBER_INVITE_CODE"))
	providedInvite := strings.TrimSpace(input.InviteCode)
	if expectedInvite == "" || providedInvite != expectedInvite {
		return nil, errors.New("INVALID_INVITE_CODE")
	}

	email := strings.ToLower(strings.TrimSpace(input.Email))
	phone := strings.TrimSpace(input.Phone)

	hashed, err := bcrypt.GenerateFromPassword([]byte(input.Password), bcrypt.DefaultCost)
	if err != nil {
		return nil, err
	}

	var createdBarber models.Barber
	err = s.db.Transaction(func(tx *gorm.DB) error {
		var existing int64
		if err := tx.Model(&models.User{}).
			Where("LOWER(email) = ? OR phone = ?", email, phone).
			Count(&existing).Error; err != nil {
			return err
		}
		if existing > 0 {
			return errors.New("DUPLICATE_USER")
		}

		user := models.User{
			FullName:     strings.TrimSpace(input.FullName),
			Email:        email,
			Phone:        phone,
			PasswordHash: string(hashed),
			Role:         "barber",
			IsActive:     true,
		}
		if err := tx.Create(&user).Error; err != nil {
			if isDuplicateKeyError(err) {
				return errors.New("DUPLICATE_USER")
			}
			return err
		}

		barber := models.Barber{
			UserID:    user.ID,
			Specialty: strings.TrimSpace(input.Specialty),
			Bio:       strings.TrimSpace(input.Bio),
			PhotoURL:  strings.TrimSpace(input.PhotoURL),
			Status:    "ready",
		}
		if err := tx.Create(&barber).Error; err != nil {
			return err
		}

		barber.User = user
		createdBarber = barber
		return nil
	})
	if err != nil {
		return nil, err
	}

	return &createdBarber, nil
}

func isDuplicateKeyError(err error) bool {
	if err == nil {
		return false
	}
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "duplicate key") || strings.Contains(msg, "unique constraint") || strings.Contains(msg, "sqlstate 23505")
}